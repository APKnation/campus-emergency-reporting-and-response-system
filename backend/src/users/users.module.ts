import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.js';
import { SessionsModule } from '../auth/sessions.js';
import { GeoModule } from '../geo/geo.js';
import { ResponseTeam } from '../teams/team.entity.js';
import { User } from './user.entity.js';
import { UsersResolver } from './users.resolver.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User, ResponseTeam]), AuditModule, SessionsModule, GeoModule],
  providers: [UsersService, UsersResolver],
  exports: [UsersService, TypeOrmModule],
})
export class UsersModule {}
