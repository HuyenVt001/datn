import {
  BadRequestException,
  Controller,
  MaxFileSizeValidator,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { FirebaseAdminGuard } from '../common/guards/firebase-admin.guard';
import { FirebaseAuthGuard } from '../common/guards/firebase-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { UploadService } from './upload.service';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25MB — du cho anh + video 5s

/** Swagger schema dung chung cho body multipart. */
const FILE_BODY_SCHEMA = {
  schema: {
    type: 'object' as const,
    properties: { file: { type: 'string' as const, format: 'binary' } },
  },
};

@ApiTags('upload')
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  // ==== Luong USER (Firebase token) ====

  @Post()
  @ApiBearerAuth('firebase')
  @UseGuards(FirebaseAuthGuard)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY_SCHEMA)
  @ApiOperation({ summary: 'Upload a photo/video to Cloudinary (video max 5s), returns the URL' })
  async upload(
    @UploadedFile(
      new ParseFilePipe({
        validators: [new MaxFileSizeValidator({ maxSize: MAX_UPLOAD_BYTES })],
        fileIsRequired: true,
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.doUpload(file);
  }

  // ==== Luong ADMIN (Firebase ID token + claim admin) — upload anh khung tu trang admin ====

  @Post('admin')
  @ApiBearerAuth('admin')
  @UseGuards(FirebaseAdminGuard, RolesGuard)
  @Roles('admin')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody(FILE_BODY_SCHEMA)
  @ApiOperation({ summary: '[Admin] Upload an image (frames...) to Cloudinary, returns the URL' })
  async uploadAsAdmin(
    @UploadedFile(
      new ParseFilePipe({
        validators: [new MaxFileSizeValidator({ maxSize: MAX_UPLOAD_BYTES })],
        fileIsRequired: true,
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.doUpload(file);
  }

  private doUpload(file: Express.Multer.File) {
    // audio/: tin nhan thoai (VOICE) ghi tu app (.m4a = audio/mp4)
    const allowed = ['image/', 'video/', 'audio/'];
    if (!allowed.some((prefix) => file.mimetype.startsWith(prefix))) {
      throw new BadRequestException('Only image, video or audio files are accepted.');
    }
    return this.uploadService.upload(file);
  }
}
