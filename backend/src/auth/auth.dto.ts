import { Field, InputType, ObjectType } from '@nestjs/graphql';
import { IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Role } from '../common/enums.js';
import { PASSWORD_MESSAGE, PASSWORD_PATTERN } from '../common/password.js';
import { User } from '../users/user.entity.js';
import { PHONE_MESSAGE, PHONE_PATTERN } from '../common/phone.js';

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
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone?: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  identifier?: string;
}

@InputType()
export class LoginInput {
  @Field()
  @IsEmail()
  email: string;

  @Field()
  @IsString()
  @MaxLength(128)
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

  @Field(() => User)
  user: User;
}
