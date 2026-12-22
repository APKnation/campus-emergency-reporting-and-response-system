import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import { IS_PUBLIC_KEY, ROLES_KEY, getRequest } from '../common/auth.decorators.js';
import { Role } from '../common/enums.js';
import { toAuthUser, UsersService } from '../users/users.service.js';
import { SessionsService } from './sessions.js';

export interface JwtPayload {
  sub: string;
  role: Role;
  /** Session id. Tokens without one are rejected. */
  sid?: string;
}

export function extractBearerToken(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

/**
 * Global guard: authenticates every request unless marked @Public().
 * The user is always re-loaded so deactivated accounts lose access immediately.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = getRequest(context);
    const token = extractBearerToken(req?.headers?.authorization);

    if (token) {
      try {
        const payload = await this.jwt.verifyAsync<JwtPayload>(token);
        // The session must still exist: logging out or revoking it ends access at once.
        if (payload.sid && (await this.sessions.isActive(payload.sid))) {
          const user = await this.users.findById(payload.sub);
          if (user?.isActive) req.user = { ...toAuthUser(user), sessionId: payload.sid };
        }
      } catch {
        // Invalid or expired token: treated as anonymous below.
      }
    }

    if (isPublic) return true;
    if (!req?.user) throw new UnauthorizedException('Authentication required');
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const user = getRequest(context)?.user;
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }
}

/** ThrottlerGuard that understands GraphQL execution contexts. */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  protected override getRequestResponse(context: ExecutionContext) {
    if (context.getType<string>() === 'graphql') {
      const ctx = GqlExecutionContext.create(context).getContext();
      return { req: ctx.req, res: ctx.res ?? ctx.req.res };
    }
    const http = context.switchToHttp();
    return { req: http.getRequest(), res: http.getResponse() };
  }
}
