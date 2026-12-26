import { Field, Float, ID, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Role } from '../common/enums.js';
import { ResponseTeam } from '../teams/team.entity.js';

@ObjectType()
@Entity('users')
export class User {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Index({ unique: true })
  @Column({ length: 255 })
  email: string;

  @Column({ type: 'varchar', length: 255, select: false })
  passwordHash: string;

  /** Google account id, set once the user has continued with Google. */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, nullable: true, select: false })
  googleSub: string | null;

  @Field()
  @Column({ length: 120 })
  fullName: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 30, nullable: true })
  phone: string | null;

  /** Student number or staff ID. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 50, nullable: true })
  identifier: string | null;

  @Field(() => Role)
  @Index()
  @Column({ type: 'enum', enum: Role, default: Role.STUDENT })
  role: Role;

  /** Small profile picture stored as a data URL (resized by the client). */
  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  avatar: string | null;

  /** Where the user says they are (set at registration or from the profile page). */
  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 200, nullable: true })
  locationName: string | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  locationUpdatedAt: Date | null;

  @Field()
  @Column({ default: true })
  isActive: boolean;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  teamId: string | null;

  @Field(() => ResponseTeam, { nullable: true })
  @ManyToOne(() => ResponseTeam, (team) => team.members, { nullable: true, onDelete: 'SET NULL' })
  team?: Relation<ResponseTeam> | null;

  @Column({ type: 'varchar', length: 64, nullable: true, select: false })
  resetTokenHash: string | null;

  @Column({ type: 'timestamptz', nullable: true, select: false })
  resetTokenExpiresAt: Date | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
