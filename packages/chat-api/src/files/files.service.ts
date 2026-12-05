import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { RequestUploadUrlDto } from './dto/files.dto';

@Injectable()
export class FilesService {
  private s3Client: S3Client;
  private s3PublicClient: S3Client;
  private bucket: string;
  private maxFileSize: number;
  private expiresIn: number;

  constructor(private readonly config: ConfigService) {
    const region = this.config.get<string>('S3_REGION') || 'us-east-1';
    const credentials = {
      accessKeyId: this.config.get<string>('S3_ACCESS_KEY')!,
      secretAccessKey: this.config.get<string>('S3_SECRET_KEY')!,
    };
    const forcePathStyle =
      this.config.get<boolean>('S3_FORCE_PATH_STYLE') ?? true;

    this.bucket = this.config.get<string>('S3_BUCKET')!;
    this.maxFileSize =
      this.config.get<number>('MAX_FILE_SIZE_BYTES') || 26_214_400;
    this.expiresIn = this.config.get<number>('S3_PRESIGNED_EXPIRES') || 300;

    const s3Config = {
      region,
      credentials,
      forcePathStyle,
      requestChecksumCalculation: 'WHEN_REQUIRED' as const,
      responseChecksumValidation: 'WHEN_REQUIRED' as const,
    };

    this.s3Client = new S3Client({
      ...s3Config,
      endpoint: this.config.get<string>('S3_ENDPOINT'),
    });

    this.s3PublicClient = new S3Client({
      ...s3Config,
      endpoint: this.config.get<string>('S3_PUBLIC_ENDPOINT'),
    });
  }

  async createUploadUrl(userId: string, dto: RequestUploadUrlDto) {
    if (dto.sizeBytes > this.maxFileSize) {
      throw new BadRequestException(
        `File size exceeds maximum allowed limit of ${this.maxFileSize} bytes`,
      );
    }

    // Генерируем обезличенный путь в S3, чтобы не раскрывать имена файлов на сервере
    const datePrefix = new Date().toISOString().slice(0, 10);
    const objectKey = `attachments/${datePrefix}/${userId}/${randomUUID()}.enc`;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      ContentType: dto.contentType,
    });

    const uploadUrl = await getSignedUrl(this.s3PublicClient, command, {
      expiresIn: this.expiresIn,
    });

    return {
      uploadUrl,
      objectKey,
      expiresIn: this.expiresIn,
    };
  }

  async createDownloadUrl(objectKey: string) {
    if (
      !objectKey ||
      objectKey.includes('..') ||
      (!objectKey.startsWith('attachments/') &&
        !objectKey.startsWith('avatars/'))
    ) {
      throw new BadRequestException('Invalid object key');
    }

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
    });

    const downloadUrl = await getSignedUrl(this.s3PublicClient, command, {
      expiresIn: this.expiresIn,
    });

    return { downloadUrl, expiresIn: this.expiresIn };
  }

  // Создание ссылки для загрузки аватара профиля
  async createAvatarUploadUrl(userId: string, dto: RequestUploadUrlDto) {
    if (!dto.contentType.startsWith('image/')) {
      throw new BadRequestException('Avatar must be an image');
    }
    if (dto.sizeBytes > 5 * 1024 * 1024) {
      throw new BadRequestException('Avatar size must not exceed 5 MB');
    }

    const objectKey = `avatars/${userId}/${randomUUID()}`;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      ContentType: dto.contentType,
    });

    const uploadUrl = await getSignedUrl(this.s3PublicClient, command, {
      expiresIn: this.expiresIn,
    });

    return { uploadUrl, objectKey, expiresIn: this.expiresIn };
  }
}
