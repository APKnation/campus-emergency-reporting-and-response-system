import { Injectable, Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CampusLocation, EmergencyCategory } from '../catalog/catalog.entities.js';
import { LocationType, Role, Severity } from '../common/enums.js';
import { PASSWORD_PATTERN } from '../common/password.js';
import { UsersModule } from '../users/users.module.js';
import { UsersService } from '../users/users.service.js';

const DEFAULT_CATEGORIES: Pick<EmergencyCategory, 'name' | 'icon' | 'defaultSeverity' | 'description'>[] = [
  { name: 'Fire', icon: 'fire', defaultSeverity: Severity.CRITICAL, description: 'Fire, smoke or burning smell' },
  { name: 'Medical emergency', icon: 'medical', defaultSeverity: Severity.HIGH, description: 'Illness, injury or someone unwell' },
  { name: 'Theft', icon: 'theft', defaultSeverity: Severity.MEDIUM, description: 'Stolen or missing property' },
  { name: 'Accident', icon: 'accident', defaultSeverity: Severity.HIGH, description: 'Road, laboratory or workplace accident' },
  { name: 'Security threat', icon: 'shield', defaultSeverity: Severity.HIGH, description: 'Violence, harassment or suspicious activity' },
  { name: 'Infrastructure failure', icon: 'bolt', defaultSeverity: Severity.MEDIUM, description: 'Power, water, gas or structural problems' },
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
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      if ((await this.categories.count()) === 0) {
        await this.categories.save(DEFAULT_CATEGORIES.map((c) => this.categories.create(c)));
        this.logger.log('Seeded default emergency categories');
      }
      if ((await this.locations.count()) === 0) {
        await this.locations.save(DEFAULT_LOCATIONS.map((l) => this.locations.create(l)));
        this.logger.log('Seeded University of Dodoma campus places');
      }
      await this.seedAdmin();
    } catch (err) {
      this.logger.error(`Seeding failed: ${(err as Error).message}`);
    }
  }

  private async seedAdmin(): Promise<void> {
    if ((await this.users.countByRole(Role.ADMIN)) > 0) return;
    const { email, password } = this.config.getOrThrow<{ email: string; password: string }>('seedAdmin');
    if (!email || !PASSWORD_PATTERN.test(password)) {
      this.logger.warn('No administrator exists. Set ADMIN_EMAIL and a strong ADMIN_PASSWORD to create one.');
      return;
    }
    await this.users.create({ email, password, fullName: 'System Administrator', role: Role.ADMIN });
    this.logger.warn(`Created initial administrator ${email}. Change the password after signing in.`);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([EmergencyCategory, CampusLocation]), UsersModule],
  providers: [SeedService],
})
export class SeedModule {}
