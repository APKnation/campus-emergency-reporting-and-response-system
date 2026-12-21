import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { LocationType, Severity } from '../common/enums.js';

@ObjectType()
@Entity('emergency_categories')
export class EmergencyCategory {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ length: 80, unique: true })
  name: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 300, nullable: true })
  description: string | null;

  /** Icon key understood by the frontend icon set (e.g. "fire", "medical"). */
  @Field()
  @Column({ length: 30, default: 'alert' })
  icon: string;

  @Field(() => Severity)
  @Column({ type: 'enum', enum: Severity, default: Severity.MEDIUM })
  defaultSeverity: Severity;

  /** EMERGENCY (danger, needs a fast response) or FACILITY (hostel and building problems). */
  @Field()
  @Column({ type: 'varchar', length: 12, default: 'EMERGENCY' })
  kind: string;

  @Field()
  @Column({ default: true })
  isActive: boolean;
}

@ObjectType()
@Entity('campus_locations')
export class CampusLocation {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ length: 120, unique: true })
  name: string;

  @Field(() => LocationType)
  @Column({ type: 'enum', enum: LocationType, default: LocationType.OTHER })
  type: LocationType;

  @Field(() => Float)
  @Column({ type: 'double precision' })
  latitude: number;

  @Field(() => Float)
  @Column({ type: 'double precision' })
  longitude: number;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 300, nullable: true })
  description: string | null;

  @Field()
  @Column({ default: true })
  isActive: boolean;
}

@ObjectType()
@Entity('emergency_contacts')
export class EmergencyContact {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ length: 120 })
  name: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 120, nullable: true })
  department: string | null;

  @Field()
  @Column({ length: 30 })
  phone: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Field(() => Int)
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @Field()
  @Column({ default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@ObjectType()
export class CampusConfig {
  @Field()
  name: string;

  @Field(() => Float)
  centerLat: number;

  @Field(() => Float)
  centerLng: number;

  @Field(() => Int)
  zoom: number;
}
