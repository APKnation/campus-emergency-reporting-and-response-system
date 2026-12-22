import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { Repository } from 'typeorm';
import type { JwtPayload } from '../auth/guards.js';
import { isManager, Role } from '../common/enums.js';
import { EmergencyAssignment } from '../emergencies/emergency.entities.js';
import { Emergency } from '../emergencies/emergency.entities.js';
import { toAuthUser, UsersService } from '../users/users.service.js';
import type { AuthUser } from '../common/auth.decorators.js';
import { SessionsService } from '../auth/sessions.js';

export const rooms = {
  user: (id: string) => `user:${id}`,
  emergency: (id: string) => `emergency:${id}`,
  responders: 'responders',
  campus: 'campus',
};

const RESPONDER_ROOM_ROLES: Role[] = [Role.ADMIN, Role.EMERGENCY_COORDINATOR, Role.SECURITY_OFFICER];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Socket.IO gateway. Clients authenticate with the same JWT used for GraphQL
 * (`io(url, { auth: { token } })`). Payloads carry identifiers only; clients
 * re-fetch details over GraphQL so authorisation rules stay in one place.
 */
@WebSocketGateway({ namespace: 'realtime' })
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer() server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    @InjectRepository(Emergency) private readonly emergencies: Repository<Emergency>,
    @InjectRepository(EmergencyAssignment) private readonly assignments: Repository<EmergencyAssignment>,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = (client.handshake.auth as { token?: string } | undefined)?.token;
      if (!token) throw new Error('missing token');
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      if (!payload.sid || !(await this.sessions.isActive(payload.sid))) throw new Error('session ended');
      const user = await this.users.findById(payload.sub);
      if (!user?.isActive) throw new Error('inactive user');

      client.data.user = toAuthUser(user);
      await client.join([rooms.user(user.id), rooms.campus]);
      if (RESPONDER_ROOM_ROLES.includes(user.role)) await client.join(rooms.responders);
    } catch (err) {
      this.logger.debug(`rejected socket ${client.id}: ${(err as Error).message}`);
      client.emit('auth:error', { message: 'Authentication failed' });
      client.disconnect(true);
    }
  }

  /** Subscribe to live updates and chat for one incident the user may see. */
  @SubscribeMessage('incident:join')
  async join(@ConnectedSocket() client: Socket, @MessageBody() body: { emergencyId?: string }) {
    const user = client.data.user as AuthUser | undefined;
    const id = body?.emergencyId;
    if (!user || !id || !UUID.test(id) || !(await this.canView(user, id))) {
      return { ok: false };
    }
    await client.join(rooms.emergency(id));
    return { ok: true };
  }

  @SubscribeMessage('incident:leave')
  async leave(@ConnectedSocket() client: Socket, @MessageBody() body: { emergencyId?: string }) {
    if (body?.emergencyId) await client.leave(rooms.emergency(body.emergencyId));
    return { ok: true };
  }

  emitToUsers(userIds: string[], event: string, payload: unknown): void {
    if (!userIds.length) return;
    this.server?.to(userIds.map(rooms.user)).emit(event, payload);
  }

  emitToRoom(room: string, event: string, payload: unknown): void {
    this.server?.to(room).emit(event, payload);
  }

  private async canView(user: AuthUser, emergencyId: string): Promise<boolean> {
    if (isManager(user.role)) return true;
    const emergency = await this.emergencies.findOne({ where: { id: emergencyId }, select: { id: true, reporterId: true } });
    if (!emergency) return false;
    if (emergency.reporterId === user.id) return true;
    if (user.role !== Role.SECURITY_OFFICER) return false;
    return this.assignments.exists({
      where: [{ emergencyId, officerId: user.id }, ...(user.teamId ? [{ emergencyId, teamId: user.teamId }] : [])],
    });
  }
}
