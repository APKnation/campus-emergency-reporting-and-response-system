import { Field, Float, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AssignmentStatus, EmergencyStatus, MessageType, Severity } from '../common/enums.js';
import { Emergency } from './emergency.entities.js';

@InputType()
export class CreateEmergencyInput {
  @Field(() => ID)
  @IsUUID()
  categoryId: string;

  @Field()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title: string;

  @Field()
  @IsString()
  @MinLength(10, { message: 'Please describe the emergency in a little more detail' })
  @MaxLength(4000)
  description: string;

  @Field(() => Severity)
  @IsEnum(Severity)
  severity: Severity;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  locationDescription?: string;

  @Field(() => Boolean, { defaultValue: false })
  @IsBoolean()
  isAnonymous: boolean;
}

@InputType()
export class UpdateMyEmergencyInput {
  @Field(() => ID)
  @IsUUID()
  id: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MinLength(10, { message: 'Please describe the emergency in a little more detail' })
  @MaxLength(4000)
  description?: string;

  @Field(() => Severity, { nullable: true })
  @IsOptional()
  @IsEnum(Severity)
  severity?: Severity;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  locationDescription?: string;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  isAnonymous?: boolean;
}

@InputType()
export class EmergencyFilterInput {
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @Field(() => [Severity], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsEnum(Severity, { each: true })
  priorities?: Severity[];

  @Field(() => [EmergencyStatus], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsEnum(EmergencyStatus, { each: true })
  statuses?: EmergencyStatus[];

  @Field(() => Boolean, { nullable: true, description: 'Only incidents still being handled' })
  @IsOptional()
  @IsBoolean()
  activeOnly?: boolean;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @Field(() => Date, { nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @Field(() => Date, { nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @Field(() => Int, { defaultValue: 25 })
  @Min(1)
  @Max(200)
  limit: number;

  @Field(() => Int, { defaultValue: 0 })
  @Min(0)
  offset: number;
}

@ObjectType()
export class EmergencyPage {
  @Field(() => [Emergency])
  items: Emergency[];

  @Field(() => Int)
  total: number;
}

@InputType()
export class UpdateClassificationInput {
  @Field(() => ID)
  @IsUUID()
  emergencyId: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @Field(() => Severity, { nullable: true })
  @IsOptional()
  @IsEnum(Severity)
  priority?: Severity;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

@InputType()
export class ChangeStatusInput {
  @Field(() => ID)
  @IsUUID()
  emergencyId: string;

  @Field(() => EmergencyStatus)
  @IsEnum(EmergencyStatus)
  status: EmergencyStatus;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

@InputType()
export class AssignEmergencyInput {
  @Field(() => ID)
  @IsUUID()
  emergencyId: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  officerId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

@InputType()
export class RespondToAssignmentInput {
  @Field(() => ID)
  @IsUUID()
  assignmentId: string;

  @Field()
  @IsBoolean()
  accept: boolean;

  @Field(() => String, { nullable: true, description: 'Required when rejecting' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

@InputType()
export class UpdateResponseStatusInput {
  @Field(() => ID)
  @IsUUID()
  assignmentId: string;

  @Field(() => AssignmentStatus)
  @IsEnum(AssignmentStatus)
  status: AssignmentStatus;
}

@InputType()
export class PostMessageInput {
  @Field(() => ID)
  @IsUUID()
  emergencyId: string;

  @Field()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;

  @Field(() => MessageType, { defaultValue: MessageType.MESSAGE })
  @IsEnum(MessageType)
  type: MessageType;
}

@InputType()
export class SubmitResolutionInput {
  @Field(() => ID)
  @IsUUID()
  emergencyId: string;

  @Field()
  @IsString()
  @MinLength(10, { message: 'Summarise how the incident was resolved' })
  @MaxLength(4000)
  summary: string;
}

@InputType()
export class ReopenInput {
  @Field(() => ID)
  @IsUUID()
  emergencyId: string;

  @Field()
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason: string;
}
