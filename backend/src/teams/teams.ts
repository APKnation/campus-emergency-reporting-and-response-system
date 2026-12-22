import { ConflictException, Injectable, Module, NotFoundException } from '@nestjs/common';
import { Args, Field, ID, InputType, Mutation, Query, Resolver } from '@nestjs/graphql';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { Repository } from 'typeorm';
import { AuditModule, AuditService } from '../audit/audit.js';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { MANAGER_ROLES, Role } from '../common/enums.js';
import { EmergencyAssignment } from '../emergencies/emergency.entities.js';
import { ResponseTeam } from './team.entity.js';

@InputType()
export class TeamInput {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  id?: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Injectable()
export class TeamsService {
  constructor(@InjectRepository(ResponseTeam) private readonly repo: Repository<ResponseTeam>) {}

  list(): Promise<ResponseTeam[]> {
    return this.repo.find({ relations: { members: true }, order: { name: 'ASC' } });
  }

  async get(id: string): Promise<ResponseTeam> {
    const team = await this.repo.findOne({ where: { id }, relations: { members: true } });
    if (!team) throw new NotFoundException('Team not found');
    return team;
  }

  async save(input: TeamInput): Promise<ResponseTeam> {
    const clash = await this.repo.findOne({ where: { name: input.name.trim() } });
    if (clash && clash.id !== input.id) throw new ConflictException('A team with this name already exists');
    const team = input.id ? await this.get(input.id) : this.repo.create();
    team.name = input.name.trim();
    if (input.description !== undefined) team.description = input.description || null;
    if (input.isActive !== undefined) team.isActive = input.isActive;
    delete team.members;
    const saved = await this.repo.save(team);
    return this.get(saved.id);
  }

  /** Members stay, without a team. */
  async remove(id: string): Promise<ResponseTeam> {
    const team = await this.get(id);
    if (await this.repo.manager.count(EmergencyAssignment, { where: { teamId: id, isActive: true } })) {
      throw new ConflictException('This team has an active assignment. Reassign it first, then delete');
    }
    await this.repo.delete(id);
    return team;
  }
}

@Resolver(() => ResponseTeam)
export class TeamsResolver {
  constructor(
    private readonly teams: TeamsService,
    private readonly audit: AuditService,
  ) {}

  @Roles(...MANAGER_ROLES)
  @Query(() => [ResponseTeam])
  teamsList() {
    return this.teams.list();
  }

  @Roles(Role.ADMIN)
  @Mutation(() => ResponseTeam)
  async saveTeam(@CurrentUser() actor: AuthUser, @Args('input') input: TeamInput) {
    const team = await this.teams.save(input);
    await this.audit.log({
      actor,
      action: input.id ? 'team.updated' : 'team.created',
      entity: 'ResponseTeam',
      entityId: team.id,
      details: { name: team.name, isActive: team.isActive },
    });
    return team;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => Boolean)
  async deleteTeam(@CurrentUser() actor: AuthUser, @Args('id', { type: () => ID }) id: string) {
    const team = await this.teams.remove(id);
    await this.audit.log({ actor, action: 'team.deleted', entity: 'ResponseTeam', entityId: id, details: { name: team.name } });
    return true;
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([ResponseTeam]), AuditModule],
  providers: [TeamsService, TeamsResolver],
  exports: [TeamsService],
})
export class TeamsModule {}
