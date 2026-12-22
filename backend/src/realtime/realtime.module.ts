import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Emergency, EmergencyAssignment } from '../emergencies/emergency.entities.js';
import { UsersModule } from '../users/users.module.js';
import { SessionsModule } from '../auth/sessions.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [TypeOrmModule.forFeature([Emergency, EmergencyAssignment]), UsersModule, SessionsModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
