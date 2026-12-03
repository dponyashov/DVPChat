import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MemberRole } from '../../generated/prisma/client';

export class CreatePrivateChatDto {
  @IsUUID()
  @IsNotEmpty()
  targetUserId: string;
}

export class GroupMemberKeyDto {
  @IsUUID()
  userId: string;

  @IsString()
  @IsNotEmpty()
  encryptedGroupKey: string; // Ключ группы, зашифрованный публичным ключом этого участника
}

export class CreateGroupChatDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupMemberKeyDto)
  members: GroupMemberKeyDto[]; // Включая самого создателя (OWNER)
}

export class AddGroupMemberDto {
  @IsUUID()
  userId: string;

  @IsString()
  @IsNotEmpty()
  encryptedGroupKey: string;

  @IsOptional()
  @IsEnum(MemberRole)
  role?: MemberRole;
}

export class UpdateMemberRoleDto {
  @IsEnum(MemberRole)
  role: MemberRole;
}
