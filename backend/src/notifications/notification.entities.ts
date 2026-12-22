import { Field, ID, ObjectType } from '@nestjs/graphql';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { NotificationType, Severity } from '../common/enums.js';

@ObjectType()
@Entity('notifications')
@Index(['userId', 'readAt', 'createdAt'])
export class Notification {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Field(() => NotificationType)
  @Column({ type: 'enum', enum: NotificationType })
  type: NotificationType;

  @Field()
  @Column({ length: 160 })
  title: string;

  @Field()
  @Column({ type: 'text' })
  body: string;

  @Field(() => ID, { nullable: true })
  @Column({ type: 'uuid', nullable: true })
  emergencyId: string | null;

  @Field(() => Date, { nullable: true })
  @Column({ type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}

@ObjectType()
@Entity('announcements')
export class Announcement {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ length: 160 })
  title: string;

  @Field()
  @Column({ type: 'text' })
  body: string;

  @Field(() => Severity)
  @Column({ type: 'enum', enum: Severity, default: Severity.MEDIUM })
  severity: Severity;

  @Field()
  @Column({ length: 120 })
  authorName: string;

  /** Place the announcement is about; null means the whole campus. */
  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 160, nullable: true })
  location: string | null;

  @Column({ type: 'uuid', nullable: true })
  authorId: string | null;

  @Field()
  @Index()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
