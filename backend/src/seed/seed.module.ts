import { Injectable, Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { In, Like, Repository } from 'typeorm';
import { CampusLocation, EmergencyCategory } from '../catalog/catalog.entities.js';
import { LocationType, Role, Severity } from '../common/enums.js';
import { PASSWORD_PATTERN } from '../common/password.js';
import { Emergency } from '../emergencies/emergency.entities.js';
import { generateReference } from '../emergencies/reference.js';
import { UsersModule } from '../users/users.module.js';
import { UsersService } from '../users/users.service.js';

const DEFAULT_CATEGORIES: Pick<EmergencyCategory, 'name' | 'icon' | 'defaultSeverity' | 'description' | 'kind'>[] = [
  { name: 'Fire', icon: 'fire', defaultSeverity: Severity.CRITICAL, description: 'Fire, smoke or burning smell', kind: 'EMERGENCY' },
  { name: 'Medical emergency', icon: 'medical', defaultSeverity: Severity.HIGH, description: 'Illness, injury or someone unwell', kind: 'EMERGENCY' },
  { name: 'Theft', icon: 'theft', defaultSeverity: Severity.MEDIUM, description: 'Stolen or missing property', kind: 'EMERGENCY' },
  { name: 'Accident', icon: 'accident', defaultSeverity: Severity.HIGH, description: 'Road, laboratory or workplace accident', kind: 'EMERGENCY' },
  { name: 'Security threat', icon: 'shield', defaultSeverity: Severity.HIGH, description: 'Violence, harassment or suspicious activity', kind: 'EMERGENCY' },
  { name: 'Infrastructure failure', icon: 'bolt', defaultSeverity: Severity.MEDIUM, description: 'Power, water, gas or structural problems', kind: 'EMERGENCY' },
  { name: 'Other problem', icon: 'alert', defaultSeverity: Severity.MEDIUM, description: 'Not in the list? Choose this and describe your problem.', kind: 'EMERGENCY' },
  // Hostel and facility problems
  { name: 'Burst water pipe', icon: 'droplet', defaultSeverity: Severity.HIGH, description: 'Pipe burst or water flooding a room or compound', kind: 'FACILITY' },
  { name: 'No water supply', icon: 'droplet', defaultSeverity: Severity.MEDIUM, description: 'Taps are dry in a hostel, hall or office', kind: 'FACILITY' },
  { name: 'Dirty or unsafe water', icon: 'droplet', defaultSeverity: Severity.HIGH, description: 'Well, borehole or tap water is dirty or smells', kind: 'FACILITY' },
  { name: 'Dirty toilets', icon: 'broom', defaultSeverity: Severity.MEDIUM, description: 'Toilets or bathrooms are not clean', kind: 'FACILITY' },
  { name: 'Leaking toilets or sewage', icon: 'wrench', defaultSeverity: Severity.MEDIUM, description: 'Leaking toilet, blocked drain or sewage overflow', kind: 'FACILITY' },
  { name: 'Cleaning not done', icon: 'broom', defaultSeverity: Severity.LOW, description: 'Rooms, corridors or compound are not being cleaned', kind: 'FACILITY' },
  { name: 'Broken bed or furniture', icon: 'bed', defaultSeverity: Severity.LOW, description: 'Damaged bed, desk, chair, door or window', kind: 'FACILITY' },
  { name: 'Missing mattress', icon: 'bed', defaultSeverity: Severity.LOW, description: 'No mattress or bedding in an allocated room', kind: 'FACILITY' },
  { name: 'No electricity or lights', icon: 'bulb', defaultSeverity: Severity.MEDIUM, description: 'Power is off, sockets fail or lights are missing', kind: 'FACILITY' },
  { name: 'Other hostel problem', icon: 'wrench', defaultSeverity: Severity.LOW, description: 'Any other problem students face in their hostel', kind: 'FACILITY' },
];

/**
 * University of Dodoma places, positioned from OpenStreetMap. Positions are approximate:
 * check them and add missing colleges (e.g. Business Education, Health Sciences) under Admin → Campus locations.
 */
const DEFAULT_LOCATIONS: Pick<CampusLocation, 'name' | 'type' | 'latitude' | 'longitude' | 'description'>[] = [
  { name: 'College of Informatics and Virtual Education (CIVE)', type: LocationType.COLLEGE, latitude: -6.21704, longitude: 35.80889, description: 'CIVE administration' },
  { name: 'College of Natural and Mathematical Sciences (CNMS)', type: LocationType.COLLEGE, latitude: -6.22167, longitude: 35.82116, description: null },
  { name: 'College of Earth Sciences and Engineering (CoEES)', type: LocationType.COLLEGE, latitude: -6.22874, longitude: 35.81064, description: null },
  { name: 'College of Education (CoED)', type: LocationType.COLLEGE, latitude: -6.22764, longitude: 35.83649, description: null },
  { name: 'College of Humanities and Social Sciences (CHSS)', type: LocationType.COLLEGE, latitude: -6.21234, longitude: 35.79388, description: 'Academic block, Humanities' },
  { name: 'Block 13 (COBE Hostel)', type: LocationType.HOSTEL, latitude: -6.21824, longitude: 35.7824, description: null },
  { name: 'Block 16 (COBE Hostel)', type: LocationType.HOSTEL, latitude: -6.21832, longitude: 35.78143, description: null },
  { name: 'Lecture Rooms A (LRA)', type: LocationType.LECTURE_HALL, latitude: -6.21392, longitude: 35.80838, description: null },
  { name: 'Lecture Rooms B (LRB)', type: LocationType.LECTURE_HALL, latitude: -6.21388, longitude: 35.8094, description: null },
  { name: 'CIVE Library', type: LocationType.LIBRARY, latitude: -6.2157, longitude: 35.81241, description: null },
  { name: 'CoED Library', type: LocationType.LIBRARY, latitude: -6.22697, longitude: 35.83664, description: null },
  { name: 'University Administration Block', type: LocationType.ADMINISTRATIVE, latitude: -6.21485, longitude: 35.82481, description: null },
  { name: 'University Hospital', type: LocationType.OTHER, latitude: -6.21453, longitude: 35.79579, description: 'Medical help' },
  { name: 'CIVE Dispensary', type: LocationType.OTHER, latitude: -6.21672, longitude: 35.81342, description: 'Medical help' },
];

/** First-run data: the default categories and an initial administrator. */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(EmergencyCategory) private readonly categories: Repository<EmergencyCategory>,
    @InjectRepository(CampusLocation) private readonly locations: Repository<CampusLocation>,
    @InjectRepository(Emergency) private readonly emergencies: Repository<Emergency>,
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Each step is independent: a failure in one must never stop the administrator from being created.
    await this.step('catalogue', () => this.seedCatalogue());
    await this.step('administrator', () => this.seedAdmin());
    await this.step('references', () => this.shortenReferences());
  }

  /** Reports created before short references (EM-261221-7WHLSA) get a new number, once. */
  private async shortenReferences(): Promise<void> {
    const old = await this.emergencies.find({ where: { reference: Like('EM-%') }, select: { id: true, reference: true } });
    for (const { id, reference } of old) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const next = generateReference(attempt);
        try {
          await this.emergencies
            .createQueryBuilder()
            .update()
            // Keep `updatedAt`: renumbering is not activity on the incident.
            .set({ reference: next, updatedAt: () => '"updatedAt"' })
            .where('id = :id', { id })
            .execute();
          this.logger.log(`Reference ${reference} is now ${next}`);
          break;
        } catch (err) {
          // 23505 = unique_violation: the number is taken, try another.
          if ((err as { code?: string }).code !== '23505' || attempt === 11) throw err;
        }
      }
    }
  }

  private async step(name: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (err) {
      this.logger.error(`Seeding ${name} failed: ${(err as Error).message}. If tables are missing, set DB_SYNC=true once and restart.`);
    }
  }

  private async seedCatalogue(): Promise<void> {
    // Only for an empty database, so that categories the administrator deleted stay deleted.
    if ((await this.categories.count()) === 0) {
      await this.categories.save(DEFAULT_CATEGORIES.map((c) => this.categories.create(c)));
      this.logger.log(`Seeded ${DEFAULT_CATEGORIES.length} emergency categories`);
    }
    // Databases created before `kind` existed: mark the hostel and facility defaults.
    const facility = DEFAULT_CATEGORIES.filter((c) => c.kind === 'FACILITY').map((c) => c.name);
    await this.categories.update({ name: In(facility), kind: 'EMERGENCY' }, { kind: 'FACILITY' });
    if ((await this.locations.count()) === 0) {
      await this.locations.save(DEFAULT_LOCATIONS.map((l) => this.locations.create(l)));
      this.logger.log('Seeded University of Dodoma campus places');
    }
  }

  private async seedAdmin(): Promise<void> {
    if ((await this.users.countByRole(Role.ADMIN)) > 0) return;
    const { email, password } = this.config.getOrThrow<{ email: string; password: string }>('seedAdmin');
    if (!email || !PASSWORD_PATTERN.test(password)) {
      this.logger.warn(`No administrator exists and none can be created: ${!email ? 'ADMIN_EMAIL is not set' : 'ADMIN_PASSWORD is missing or too weak (use 8+ characters with letters and numbers)'}.`);
      return;
    }
    await this.users.create({ email, password, fullName: 'System Administrator', role: Role.ADMIN });
    this.logger.warn(`Created initial administrator ${email}. Change the password after signing in.`);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([EmergencyCategory, CampusLocation, Emergency]), UsersModule],
  providers: [SeedService],
})
export class SeedModule {}
