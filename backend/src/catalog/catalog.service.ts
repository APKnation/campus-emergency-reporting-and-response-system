import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CacheService } from '../redis/redis.module.js';
import { Emergency } from '../emergencies/emergency.entities.js';
import { CategoryInput, ContactInput, LocationInput } from './catalog.inputs.js';
import { CampusConfig, CampusLocation, EmergencyCategory, EmergencyContact } from './catalog.entities.js';

const KEYS = {
  categories: 'catalog:categories',
  locations: 'catalog:locations',
  contacts: 'catalog:contacts',
};
const TTL = 600;

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(EmergencyCategory) private readonly categories: Repository<EmergencyCategory>,
    @InjectRepository(CampusLocation) private readonly locations: Repository<CampusLocation>,
    @InjectRepository(EmergencyContact) private readonly contacts: Repository<EmergencyContact>,
    private readonly cache: CacheService,
    private readonly config: ConfigService,
  ) {}

  campusConfig(): CampusConfig {
    const c = this.config.getOrThrow<{ name: string; lat: number; lng: number; zoom: number }>('campus');
    return { name: c.name, centerLat: c.lat, centerLng: c.lng, zoom: c.zoom };
  }

  // ---- Categories -------------------------------------------------------

  activeCategories(): Promise<EmergencyCategory[]> {
    return this.cache.wrap(KEYS.categories, TTL, () =>
      this.categories.find({ where: { isActive: true }, order: { name: 'ASC' } }),
    );
  }

  allCategories(): Promise<EmergencyCategory[]> {
    return this.categories.find({ order: { name: 'ASC' } });
  }

  async getActiveCategory(id: string): Promise<EmergencyCategory> {
    const category = await this.categories.findOne({ where: { id, isActive: true } });
    if (!category) throw new NotFoundException('Emergency category not found');
    return category;
  }

  async saveCategory(input: CategoryInput): Promise<EmergencyCategory> {
    const clash = await this.categories.findOne({ where: { name: input.name.trim() } });
    if (clash && clash.id !== input.id) throw new ConflictException('A category with this name already exists');
    const entity = input.id ? await this.requireOne(this.categories, input.id) : this.categories.create();
    entity.name = input.name.trim();
    if (input.description !== undefined) entity.description = input.description || null;
    if (input.icon !== undefined) entity.icon = input.icon;
    if (input.defaultSeverity !== undefined) entity.defaultSeverity = input.defaultSeverity;
    if (input.kind !== undefined) entity.kind = input.kind;
    if (input.isActive !== undefined) entity.isActive = input.isActive;
    const saved = await this.categories.save(entity);
    await this.cache.del(KEYS.categories);
    return saved;
  }

  async deleteCategory(id: string): Promise<EmergencyCategory> {
    const entity = await this.requireOne(this.categories, id);
    if (await this.categories.manager.count(Emergency, { where: { categoryId: id } })) {
      throw new ConflictException('Incident reports use this category. Hide it instead');
    }
    const { name } = entity;
    await this.categories.delete(id);
    await this.cache.del(KEYS.categories);
    return { ...entity, name };
  }

  // ---- Locations --------------------------------------------------------

  activeLocations(): Promise<CampusLocation[]> {
    return this.cache.wrap(KEYS.locations, TTL, () =>
      this.locations.find({ where: { isActive: true }, order: { name: 'ASC' } }),
    );
  }

  allLocations(): Promise<CampusLocation[]> {
    return this.locations.find({ order: { name: 'ASC' } });
  }

  async getLocation(id: string): Promise<CampusLocation> {
    return this.requireOne(this.locations, id, 'Campus location not found');
  }

  async saveLocation(input: LocationInput): Promise<CampusLocation> {
    const clash = await this.locations.findOne({ where: { name: input.name.trim() } });
    if (clash && clash.id !== input.id) throw new ConflictException('A location with this name already exists');
    const entity = input.id ? await this.requireOne(this.locations, input.id) : this.locations.create();
    entity.name = input.name.trim();
    entity.type = input.type;
    entity.latitude = input.latitude;
    entity.longitude = input.longitude;
    if (input.description !== undefined) entity.description = input.description || null;
    if (input.isActive !== undefined) entity.isActive = input.isActive;
    const saved = await this.locations.save(entity);
    await this.cache.del(KEYS.locations);
    return saved;
  }

  async deleteLocation(id: string): Promise<CampusLocation> {
    const entity = await this.requireOne(this.locations, id);
    if (await this.locations.manager.count(Emergency, { where: { locationId: id } })) {
      throw new ConflictException('Incident reports use this location. Hide it instead');
    }
    await this.locations.delete(id);
    await this.cache.del(KEYS.locations);
    return entity;
  }

  // ---- Contacts ---------------------------------------------------------

  activeContacts(): Promise<EmergencyContact[]> {
    return this.cache.wrap(KEYS.contacts, TTL, () =>
      this.contacts.find({ where: { isActive: true }, order: { sortOrder: 'ASC', name: 'ASC' } }),
    );
  }

  allContacts(): Promise<EmergencyContact[]> {
    return this.contacts.find({ order: { sortOrder: 'ASC', name: 'ASC' } });
  }

  async saveContact(input: ContactInput): Promise<EmergencyContact> {
    const entity = input.id ? await this.requireOne(this.contacts, input.id) : this.contacts.create();
    entity.name = input.name.trim();
    entity.phone = input.phone.trim();
    if (input.department !== undefined) entity.department = input.department || null;
    if (input.email !== undefined) entity.email = input.email || null;
    if (input.sortOrder !== undefined) entity.sortOrder = input.sortOrder;
    if (input.isActive !== undefined) entity.isActive = input.isActive;
    const saved = await this.contacts.save(entity);
    await this.cache.del(KEYS.contacts);
    return saved;
  }

  async deleteContact(id: string): Promise<void> {
    const entity = await this.requireOne(this.contacts, id);
    await this.contacts.remove(entity);
    await this.cache.del(KEYS.contacts);
  }

  private async requireOne<T extends { id: string }>(
    repo: Repository<T>,
    id: string,
    message = 'Record not found',
  ): Promise<T> {
    const found = await repo.findOne({ where: { id } as any });
    if (!found) throw new NotFoundException(message);
    return found;
  }
}
