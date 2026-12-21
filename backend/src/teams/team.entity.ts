import { Field, ID, ObjectType } from '@nestjs/graphql';
import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, Relation } from 'typeorm';
import { User } from '../users/user.entity.js';

@ObjectType()
@Entity('response_teams')
export class ResponseTeam {
  @Field(() => ID)
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Field()
  @Column({ length: 100, unique: true })
  name: string;

  @Field(() => String, { nullable: true })
  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Field()
  @Column({ default: true })
  isActive: boolean;

  @Field(() => [User], { nullable: true })
  @OneToMany(() => User, (user) => user.team)
  members?: Relation<User>[];

  @Field()
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
