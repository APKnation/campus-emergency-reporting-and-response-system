import { Injectable, Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmergencyCategory } from '../catalog/catalog.entities.js';
import { Role, Severity } from '../common/enums.js';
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

/** First-run data: the default categories and an initial administrator. */
@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(EmergencyCategory) private readonly categories: Repository<EmergencyCategory>,
    private readonly users: UsersService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      if ((await this.categories.count()) === 0) {
        await this.categories.save(DEFAULT_CATEGORIES.map((c) => this.categories.create(c)));
        this.logger.log('Seeded default emergency categories');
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
  imports: [TypeOrmModule.forFeature([EmergencyCategory]), UsersModule],
  providers: [SeedService],
})
export class SeedModule {}
