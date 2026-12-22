import { Module } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule, AuditService } from '../audit/audit.js';
import { CurrentUser, Public, Roles, type AuthUser } from '../common/auth.decorators.js';
import { Role } from '../common/enums.js';
import { CampusConfig, CampusLocation, EmergencyCategory, EmergencyContact } from './catalog.entities.js';
import { CategoryInput, ContactInput, LocationInput } from './catalog.inputs.js';
import { CatalogService } from './catalog.service.js';

@Resolver()
export class CatalogResolver {
  constructor(
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
  ) {}

  /** Public: shown on the sign-in page and offline-friendly contact card. */
  @Public()
  @Query(() => [EmergencyContact])
  emergencyContacts() {
    return this.catalog.activeContacts();
  }

  @Public()
  @Query(() => CampusConfig)
  campusConfig() {
    return this.catalog.campusConfig();
  }

  @Query(() => [EmergencyCategory])
  emergencyCategories() {
    return this.catalog.activeCategories();
  }

  @Query(() => [CampusLocation])
  campusLocations() {
    return this.catalog.activeLocations();
  }

  // ---- Administration ---------------------------------------------------

  @Roles(Role.ADMIN)
  @Query(() => [EmergencyCategory])
  adminCategories() {
    return this.catalog.allCategories();
  }

  @Roles(Role.ADMIN)
  @Query(() => [CampusLocation])
  adminLocations() {
    return this.catalog.allLocations();
  }

  @Roles(Role.ADMIN)
  @Query(() => [EmergencyContact])
  adminContacts() {
    return this.catalog.allContacts();
  }

  @Roles(Role.ADMIN)
  @Mutation(() => EmergencyCategory)
  async saveCategory(@CurrentUser() actor: AuthUser, @Args('input') input: CategoryInput) {
    const saved = await this.catalog.saveCategory(input);
    await this.audit.log({
      actor,
      action: input.id ? 'category.updated' : 'category.created',
      entity: 'EmergencyCategory',
      entityId: saved.id,
      details: { name: saved.name, isActive: saved.isActive },
    });
    return saved;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => CampusLocation)
  async saveLocation(@CurrentUser() actor: AuthUser, @Args('input') input: LocationInput) {
    const saved = await this.catalog.saveLocation(input);
    await this.audit.log({
      actor,
      action: input.id ? 'location.updated' : 'location.created',
      entity: 'CampusLocation',
      entityId: saved.id,
      details: { name: saved.name, isActive: saved.isActive },
    });
    return saved;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => EmergencyContact)
  async saveContact(@CurrentUser() actor: AuthUser, @Args('input') input: ContactInput) {
    const saved = await this.catalog.saveContact(input);
    await this.audit.log({
      actor,
      action: input.id ? 'contact.updated' : 'contact.created',
      entity: 'EmergencyContact',
      entityId: saved.id,
      details: { name: saved.name },
    });
    return saved;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => Boolean)
  async deleteCategory(@CurrentUser() actor: AuthUser, @Args('id', { type: () => ID }) id: string) {
    const removed = await this.catalog.deleteCategory(id);
    await this.audit.log({ actor, action: 'category.deleted', entity: 'EmergencyCategory', entityId: id, details: { name: removed.name } });
    return true;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => Boolean)
  async deleteLocation(@CurrentUser() actor: AuthUser, @Args('id', { type: () => ID }) id: string) {
    const removed = await this.catalog.deleteLocation(id);
    await this.audit.log({ actor, action: 'location.deleted', entity: 'CampusLocation', entityId: id, details: { name: removed.name } });
    return true;
  }

  @Roles(Role.ADMIN)
  @Mutation(() => Boolean)
  async deleteContact(@CurrentUser() actor: AuthUser, @Args('id', { type: () => ID }) id: string) {
    await this.catalog.deleteContact(id);
    await this.audit.log({ actor, action: 'contact.deleted', entity: 'EmergencyContact', entityId: id });
    return true;
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([EmergencyCategory, CampusLocation, EmergencyContact]), AuditModule],
  providers: [CatalogService, CatalogResolver],
  exports: [CatalogService, TypeOrmModule],
})
export class CatalogModule {}
