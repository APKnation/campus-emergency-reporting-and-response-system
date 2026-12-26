import { Field, Float, InputType, ObjectType } from '@nestjs/graphql';
import { IsEmail, IsEnum, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Role } from '../common/enums.js';
import { PASSWORD_MESSAGE, PASSWORD_PATTERN } from '../common/password.js';
import { User } from '../users/user.entity.js';
import { normalizePhone, PHONE_MESSAGE, PHONE_PATTERN } from '../common/phone.js';
import { Transform } from 'class-transformer';
import { normalizeStudentNumber, STUDENT_NUMBER_MESSAGE, STUDENT_NUMBER_PATTERN } from '../common/student-number.js';

/** The only answer to a bad sign-in, so it never reveals which part was wrong. */
export const INCORRECT_CREDENTIALS = 'Incorrect credentials';

@InputType()
export class RegisterInput {
  @Field()
  @IsEmail()
  @MaxLength(255)
  email: string;

  @Field()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  password: string;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName: string;

  @Field(() => Role, { defaultValue: Role.STUDENT })
  @IsEnum(Role)
  role: Role;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @Transform(({ value }) => normalizePhone(value))
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @Transform(({ value }) => normalizeStudentNumber(value))
  @Matches(STUDENT_NUMBER_PATTERN, { message: STUDENT_NUMBER_MESSAGE })
  identifier?: string;

  /** Current location chosen by the user (device GPS or a pin on the map). */
  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @Field(() => Float, { nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  locationName?: string;
}

@InputType()
export class LoginInput {
  @Field()
  @IsEmail({}, { message: INCORRECT_CREDENTIALS })
  email: string;

  @Field()
  @IsString({ message: INCORRECT_CREDENTIALS })
  @MaxLength(128, { message: INCORRECT_CREDENTIALS })
  password: string;
}

@InputType()
export class ResetPasswordInput {
  @Field()
  @IsString()
  @MaxLength(128)
  token: string;

  @Field()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGE })
  newPassword: string;
}

@ObjectType()
export class AuthPayload {
  @Field()
  accessToken: string;

  /** Long-lived, single-use token that gets a new access token. Store it securely. */
  @Field()
  refreshToken: string;

  @Field(() => User)
  user: User;
}

@InputType()
export class RefreshInput {
  @Field()
  @IsString()
  @MaxLength(200)
  refreshToken: string;
}

@InputType()
export class GoogleSignInInput {
  @Field()
  @IsString()
  @MaxLength(4096)
  idToken: string;
}
