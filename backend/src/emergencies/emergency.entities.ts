import { Field, Float, ID, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { AssignmentStatus, EmergencyStatus, MessageType, Severity } from '../common/enums.js';
import { CampusLocation, EmergencyCategory } from '../catalog/catalog.entities.js';
import { ResponseTeam } from '../teams/team.entity.js';
import { User } from '../users/user.entity.js';

@ObjectType()
@Entity('emergencies')
@Index(['status', 'createdAt'])
@Index(['reporterId', 'createdAt'])
export class Emergency {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Human-friendly unique identifier, e.g. EM-261221-K7Q2XM. */
  @Field()
  @Index({ unique: true })
  @Column({ length: 24 })
  reference: string;

  @Column({ type: 'uuid' })
  reporterId: string;

  @Field(() => User, { nullable: true, description: 'Hidden for anonymous reports unless you may see it' })
  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reporterId' })
  reporter?: Relation<User> | null;

  @Field()
  @Column({ default: false })
  isAnonymous: boolean;

  @Column({ type: 'uuid' })
  categoryId: string;

  @Field(() => EmergencyCategory, { nullable: true })
  @ManyToOne(() => EmergencyCategory, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category?: Relation<EmergencyCategory>;

  @Field()
  @Column({ length: 150 })
  title: string;

  @Field()
  @Column({ type: 'text' })
  description: string;

  /** Severity as judged by the reporter. */
  @Field(() => Severity)
  @Index()
  @Column({ type: 'enum', enum: Severity })
  severity: Severity;

  /** Priority as set by the emergency desk. Starts equal to severity. */
  @Field(() => Severity)
  @Index()
  @Column({ type: 'enum', enum: Severity })
  priority: Severity;

  @Field(() => EmergencyStatus)
  @Column({ type: 'enum', enum: EmergencyStatus, default: EmergencyStatus.REPORTED })
  status: EmergencyStatus;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'double precision', nullable: true })
  latitude: number | null;

  @Field(() => Float, { nullable: true })
  @Column({ type: 'double precision', nullable: true })
  longitude: number | null;

  @Column({ type: 'uuid', nullable: true })
  locationId: string | null;

  @Field(() => CampusLocation, { nullable: true })
  @ManyToOne(() => CampusLocation, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'locationId' })
  location?: Relation<CampusLocation> | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 300, nullable: true })
  locationDescription: string | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  acknowledgedAt: Date | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  arrivedAt: Date | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  /** Automatically recorded when the report is submitted. */
  @Field()
  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field()
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @Field(() => [EmergencyAssignment], { nullable: true })
  @OneToMany(() => EmergencyAssignment, (a) => a.emergency)
  assignments?: Relation<EmergencyAssignment>[];

  @Field(() => [StatusChange], { nullable: true })
  @OneToMany(() => StatusChange, (h) => h.emergency)
  history?: Relation<StatusChange>[];

  @Field(() => [IncidentMessage], { nullable: true })
  @OneToMany(() => IncidentMessage, (m) => m.emergency)
  messages?: Relation<IncidentMessage>[];

  @Field(() => [Evidence], { nullable: true })
  @OneToMany(() => Evidence, (e) => e.emergency)
  evidence?: Relation<Evidence>[];
}

/** Append-only audit trail of status changes (NFR8.4). */
@ObjectType()
@Entity('emergency_status_history')
export class StatusChange {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  emergencyId: string;

  @ManyToOne(() => Emergency, (e) => e.history, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'emergencyId' })
  emergency?: Relation<Emergency>;

  @Field(() => EmergencyStatus, { nullable: true })
  @Column({ type: 'enum', enum: EmergencyStatus, nullable: true })
  fromStatus: EmergencyStatus | null;

  @Field(() => EmergencyStatus)
  @Column({ type: 'enum', enum: EmergencyStatus })
  toStatus: EmergencyStatus;

  @Column({ type: 'uuid', nullable: true })
  changedById: string | null;

  @Field(() => User, { nullable: true })
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changedById' })
  changedBy?: Relation<User> | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@ObjectType()
@Entity('emergency_assignments')
@Index(['officerId', 'isActive'])
export class EmergencyAssignment {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  emergencyId: string;

  @Field(() => Emergency, { nullable: true })
  @ManyToOne(() => Emergency, (e) => e.assignments, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'emergencyId' })
  emergency?: Relation<Emergency>;

  /** The responsible officer. Null while a team assignment is awaiting acceptance. */
  @Column({ type: 'uuid', nullable: true })
  officerId: string | null;

  @Field(() => User, { nullable: true })
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'officerId' })
  officer?: Relation<User> | null;

  @Column({ type: 'uuid', nullable: true })
  teamId: string | null;

  @Field(() => ResponseTeam, { nullable: true })
  @ManyToOne(() => ResponseTeam, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'teamId' })
  team?: Relation<ResponseTeam> | null;

  @Column({ type: 'uuid', nullable: true })
  assignedById: string | null;

  @Field(() => User, { nullable: true })
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assignedById' })
  assignedBy?: Relation<User> | null;

  @Field(() => AssignmentStatus)
  @Column({ type: 'enum', enum: AssignmentStatus, default: AssignmentStatus.PENDING })
  status: AssignmentStatus;

  /** True for the current assignment; superseded ones are kept for the record. */
  @Field()
  @Column({ default: true })
  isActive: boolean;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Field(() => String, { nullable: true })
  @Column({ type: 'text', nullable: true })
  rejectionReason: string | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  respondedAt: Date | null;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Field()
  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}

@ObjectType()
@Entity('incident_messages')
export class IncidentMessage {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  emergencyId: string;

  @ManyToOne(() => Emergency, (e) => e.messages, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'emergencyId' })
  emergency?: Relation<Emergency>;

  @Column({ type: 'uuid', nullable: true })
  authorId: string | null;

  @Field(() => User, { nullable: true })
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'authorId' })
  author?: Relation<User> | null;

  @Field(() => MessageType)
  @Column({ type: 'enum', enum: MessageType, default: MessageType.MESSAGE })
  type: MessageType;

  @Field()
  @Column({ type: 'text' })
  body: string;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@ObjectType()
@Entity('emergency_evidence')
export class Evidence {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  emergencyId: string;

  @ManyToOne(() => Emergency, (e) => e.evidence, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'emergencyId' })
  emergency?: Relation<Emergency>;

  @Column({ type: 'uuid', nullable: true })
  uploadedById: string | null;

  @Field()
  @Column({ length: 255 })
  originalName: string;

  /** Random file name on disk; never derived from user input. */
  @Column({ length: 80 })
  storedName: string;

  @Field()
  @Column({ length: 100 })
  mimeType: string;

  @Field(() => Int)
  @Column({ type: 'int' })
  size: number;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
