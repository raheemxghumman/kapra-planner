import { Body, Controller, Delete, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { User } from '../users/entities/user.entity.js';
import { AccountService } from './account.service.js';
import { DeleteAccountDto } from './dto/delete-account.dto.js';

@ApiTags('profile')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  /**
   * Delete my account. Needs the password. Refused (409) while a paid booking or order is still
   * open. Limited to 5 tries per minute, so the password cannot be guessed here.
   */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: User, @Body() dto: DeleteAccountDto): Promise<void> {
    return this.accountService.remove(user, dto.password);
  }
}
