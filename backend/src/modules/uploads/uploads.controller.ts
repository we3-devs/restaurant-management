import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { StorageService } from './storage.service';

@ApiTags('uploads')
@ApiBearerAuth()
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storageService: StorageService) {}

  @Post('branding')
  // Same permission that gates the settings these images are chosen from —
  // anyone who can set a logo URL can upload the logo it points at.
  @RequirePermissions('settings.manage')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary:
      'Uploads a logo or favicon image and returns its absolute URL, for use as logoUrl/faviconUrl in settings',
  })
  async uploadBranding(@UploadedFile() file?: Express.Multer.File) {
    // Multer's fileFilter rejects by skipping the file rather than throwing,
    // so an unsupported type arrives here as simply no file at all.
    if (!file) {
      throw new BadRequestException(
        'A PNG, JPEG, WebP, GIF or ICO file under 2MB is required',
      );
    }

    const url = await this.storageService.saveImage(
      file.buffer,
      file.mimetype,
      'branding',
    );
    return { url };
  }

  @Post('food')
  // Whoever can edit the menu can attach a photo to it. Separate route rather
  // than a :purpose param because @RequirePermissions is resolved per route —
  // a dynamic segment can't select the guard.
  @RequirePermissions('foods.manage')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Uploads a menu item photo and returns its absolute URL, for use as imageUrl on a food',
  })
  async uploadFoodImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException(
        'A PNG, JPEG, WebP, GIF or ICO file under 2MB is required',
      );
    }

    const url = await this.storageService.saveImage(
      file.buffer,
      file.mimetype,
      'food',
    );
    return { url };
  }

  @Post('bank-qr')
  @RequirePermissions('outlets.manage')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @ApiOperation({ summary: "Uploads an outlet's bank QR code image" })
  async uploadBankQr(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('A PNG, JPEG, WebP, GIF or ICO file under 2MB is required');
    const url = await this.storageService.saveImage(file.buffer, file.mimetype, 'bank-qr');
    return { url };
  }
}
