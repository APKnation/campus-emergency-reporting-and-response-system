import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { MANAGER_ROLES, Role } from '../common/enums.js';
import { Emergency, EmergencyAssignment, IncidentMessage } from './emergency.entities.js';
import {
  AssignEmergencyInput,
  ChangeStatusInput,
  CreateEmergencyInput,
  EmergencyFilterInput,
  EmergencyPage,
  PostMessageInput,
  ReopenInput,
  RespondToAssignmentInput,
  SubmitResolutionInput,
  UpdateClassificationInput,
  UpdateMyEmergencyInput,
  UpdateResponseStatusInput,
} from './emergency.inputs.js';
import { EmergenciesService } from './emergencies.service.js';
import { RateLimit } from '../common/rate-limit.js';
import { LIMITS } from '../common/limits.js';

/** The system administrator manages the system and cannot raise emergencies. */
const REPORTING_ROLES = Object.values(Role).filter((r) => r !== Role.ADMIN);

@Resolver(() => Emergency)
export class EmergenciesResolver {
  constructor(private readonly emergencies: EmergenciesService) {}

  // ---- Queries ----------------------------------------------------------

  @Query(() => [Emergency])
  myEmergencies(@CurrentUser() user: AuthUser) {
    return this.emergencies.listMine(user);
  }

  @Query(() => Emergency)
  emergency(@CurrentUser() user: AuthUser, @Args('id', { type: () => ID }) id: string) {
    return this.emergencies.getForUser(user, id);
  }

  @RateLimit('search', LIMITS.searchesPerMinute, 60)
  @Roles(...MANAGER_ROLES)
  @Query(() => EmergencyPage, { name: 'emergencies' })
  listEmergencies(@Args('filter', { nullable: true }) filter?: EmergencyFilterInput) {
    return this.emergencies.list(filter ?? Object.assign(new EmergencyFilterInput(), { limit: 25, offset: 0 }));
  }

  @Roles(Role.SECURITY_OFFICER)
  @Query(() => [EmergencyAssignment])
  myAssignments(@CurrentUser() user: AuthUser) {
    return this.emergencies.listAssignments(user);
  }

  @Query(() => [IncidentMessage])
  incidentMessages(@CurrentUser() user: AuthUser, @Args('emergencyId', { type: () => ID }) emergencyId: string) {
    return this.emergencies.listMessages(user, emergencyId);
  }

  // ---- Reporting --------------------------------------------------------

  @Roles(...REPORTING_ROLES)
  @Mutation(() => Emergency)
  updateMyEmergency(@CurrentUser() user: AuthUser, @Args('input') input: UpdateMyEmergencyInput) {
    return this.emergencies.updateMine(user, input);
  }

  @Roles(...REPORTING_ROLES)
  @Mutation(() => Boolean)
  deleteMyEmergency(@CurrentUser() user: AuthUser, @Args('id', { type: () => ID }) id: string) {
    return this.emergencies.deleteMine(user, id);
  }

  @RateLimit('report', LIMITS.reportsPerHour, 3600)
  @Roles(...REPORTING_ROLES)
  @Mutation(() => Emergency)
  createEmergency(@CurrentUser() user: AuthUser, @Args('input') input: CreateEmergencyInput) {
    return this.emergencies.create(user, input);
  }

  // ---- Desk actions -----------------------------------------------------

  @Roles(...MANAGER_ROLES)
  @Mutation(() => Emergency)
  updateEmergencyClassification(@CurrentUser() user: AuthUser, @Args('input') input: UpdateClassificationInput) {
    return this.emergencies.updateClassification(user, input);
  }

  @Roles(...MANAGER_ROLES)
  @Mutation(() => Emergency)
  assignEmergency(@CurrentUser() user: AuthUser, @Args('input') input: AssignEmergencyInput) {
    return this.emergencies.assign(user, input);
  }

  @Roles(...MANAGER_ROLES)
  @Mutation(() => Emergency)
  reopenEmergency(@CurrentUser() user: AuthUser, @Args('input') input: ReopenInput) {
    return this.emergencies.reopen(user, input);
  }

  /** Managers may use any valid transition; officers only IN_PROGRESS or RESOLVED on their own incidents. */
  @Roles(...MANAGER_ROLES, Role.SECURITY_OFFICER)
  @Mutation(() => Emergency)
  changeEmergencyStatus(@CurrentUser() user: AuthUser, @Args('input') input: ChangeStatusInput) {
    return this.emergencies.changeStatus(user, input);
  }

  // ---- Officer actions --------------------------------------------------

  @Roles(Role.SECURITY_OFFICER)
  @Mutation(() => EmergencyAssignment)
  respondToAssignment(@CurrentUser() user: AuthUser, @Args('input') input: RespondToAssignmentInput) {
    return this.emergencies.respondToAssignment(user, input);
  }

  @Roles(Role.SECURITY_OFFICER)
  @Mutation(() => EmergencyAssignment)
  updateResponseStatus(@CurrentUser() user: AuthUser, @Args('input') input: UpdateResponseStatusInput) {
    return this.emergencies.updateResponseStatus(user, input);
  }

  @Roles(...MANAGER_ROLES, Role.SECURITY_OFFICER)
  @Mutation(() => Emergency)
  submitResolution(@CurrentUser() user: AuthUser, @Args('input') input: SubmitResolutionInput) {
    return this.emergencies.submitResolution(user, input);
  }

  // ---- Communication ----------------------------------------------------

  @RateLimit('message', LIMITS.messagesPerMinute, 60)
  @Mutation(() => IncidentMessage)
  postIncidentMessage(@CurrentUser() user: AuthUser, @Args('input') input: PostMessageInput) {
    return this.emergencies.postMessage(user, input);
  }
}
