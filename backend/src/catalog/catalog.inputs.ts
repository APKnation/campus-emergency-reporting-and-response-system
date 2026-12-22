import { Field, Float, ID, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { LocationType, Severity } from '../common/enums.js';
import { CONTACT_PHONE_PATTERN, PHONE_MESSAGE } from '../common/phone.js';

@InputType()
export class CategoryInput {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  id?: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(/^[a-z-]{2,30}$/, { message: 'Icon must be a lowercase key' })
  icon?: string;

  @Field(() => Severity, { nullable: true })
  @IsOptional()
  @IsEnum(Severity)
  defaultSeverity?: Severity;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @Matches(/^(EMERGENCY|FACILITY)$/, { message: 'Kind must be EMERGENCY or FACILITY' })
  kind?: string;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@InputType()
export class LocationInput {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  id?: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @Field(() => LocationType)
  @IsEnum(LocationType)
  type: LocationType;

  @Field(() => Float)
  @IsLatitude()
  latitude: number;

  @Field(() => Float)
  @IsLongitude()
  longitude: number;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@InputType()
export class ContactInput {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsUUID()
  id?: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  department?: string;

  @Field()
  @Matches(CONTACT_PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsEmail()
  email?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @Min(0)
  sortOrder?: number;

  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
