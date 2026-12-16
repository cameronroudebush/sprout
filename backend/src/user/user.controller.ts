import { AuthGuard } from "@backend/auth/guard/auth.guard";
import { AdminGuard } from "@backend/auth/guard/admin.guard";
import { Configuration } from "@backend/config/core";
import { EnabledGuard } from "@backend/config/guard/enabled.guard";
import { CurrentUser } from "@backend/core/decorator/current-user.decorator";
import { UserCreationRequest } from "@backend/user/model/api/creation.request.dto";
import { UserCreationResponse } from "@backend/user/model/api/creation.response.dto";
import { ApiKeySettingsDTO } from "@backend/user/model/api/api-key-settings.dto";
import { ApiKeySettingsUpdateDTO } from "@backend/user/model/api/api-key-settings.update.dto";
import { RegisterDeviceDto } from "@backend/user/model/api/register.device.dto";
import { UserGetDTO } from "@backend/user/model/api/user.get.dto";
import { UpdateUserDto } from "@backend/user/model/api/user.update.dto";
import { UserDevice } from "@backend/user/model/user.device.model";
import { DevicePlatform } from "@backend/user/model/user.device.type";
import { User } from "@backend/user/model/user.model";
import { UserSetupContext } from "@backend/user/model/user.setup.context.model";
import { UserService } from "@backend/user/user.service";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Logger,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { FindOptionsWhere } from "typeorm";

/** This controller provides the endpoint for all User related content */
@Controller("user")
@ApiTags("User")
export class UserController {
  private readonly logger = new Logger("controller:user");

  constructor(private readonly userService: UserService) {}

  @Get("me")
  @ApiOperation({
    summary: "Get's current user info.",
    description: "Returns the current user from the database.",
  })
  @ApiOkResponse({ description: "User found successfully.", type: User })
  @ApiUnauthorizedResponse({ description: "Authentication was given but it was invalid." })
  @ApiNotFoundResponse({ description: "Authentication was given that was found to be valid but no valid user was found." })
  @AuthGuard.attachOptional()
  async me(@CurrentUser(true) user: User, @Req() req: Request) {
    const authConfig = Configuration.server.auth;
    const allowNewUsers = await this.userService.allowUserCreation();
    if (user == null) {
      if (authConfig.type === "oidc" && allowNewUsers) {
        const setup = (req as any).setupUser as UserSetupContext | undefined;
        if (setup == null) throw new UnauthorizedException();
        else throw new NotFoundException(); // We do have setup info? Then go ahead and create a new one
      } else if (authConfig.type === "local" && allowNewUsers) throw new NotFoundException();
      else throw new UnauthorizedException(); // Else this isn't a setup request. Hit em with an unauthorized
    }
    return await User.findOne({ where: { id: user.id } });
  }

  @Get("me/api-key")
  @ApiOperation({ summary: "Get current user's API key status." })
  @ApiOkResponse({ description: "Current API key status and access mode.", type: ApiKeySettingsDTO })
  @AuthGuard.attach()
  async getApiKeyStatus(@CurrentUser() user: User): Promise<ApiKeySettingsDTO> {
    return { configured: Boolean(user.apiKeyHash), readOnly: user.apiKeyReadOnly ?? true };
  }

  @Patch("me/api-key/access")
  @ApiOperation({ summary: "Update API key access mode." })
  @ApiBody({ type: ApiKeySettingsUpdateDTO })
  @ApiOkResponse({ description: "API key access mode updated successfully.", type: ApiKeySettingsDTO })
  @AuthGuard.attachSessionOnly()
  @EnabledGuard.attachDemoMode()
  async updateApiKeyAccess(@CurrentUser() user: User, @Body() data: ApiKeySettingsUpdateDTO): Promise<ApiKeySettingsDTO> {
    user.apiKeyReadOnly = data.readOnly;
    await user.update();
    return this.getApiKeyStatus(user);
  }

  @Post("me/api-key/rotate")
  @ApiOperation({
    summary: "Rotate current user's API key.",
    description: "Returns the new API key once. It cannot be retrieved again.",
  })
  @ApiCreatedResponse({ description: "New API key. Store it securely; it will not be shown again.", type: String })
  @Header("Cache-Control", "no-store")
  @AuthGuard.attachSessionOnly()
  @EnabledGuard.attachDemoMode()
  async rotateApiKey(@CurrentUser() user: User): Promise<string> {
    return await user.rotateApiKey();
  }

  @Patch("me")
  @ApiOperation({
    summary: "Update current user profile.",
    description: "Allows the authenticated user to update their email and other profile details.",
  })
  @ApiOkResponse({ description: "User updated successfully.", type: User })
  @ApiUnauthorizedResponse({ description: "User is not authenticated." })
  @AuthGuard.attach()
  @EnabledGuard.attachDemoMode()
  async updateMe(@CurrentUser() user: User, @Body() data: UpdateUserDto) {
    const updateData: Partial<User> = {};

    if (data.email) {
      // Ensure email isn't already in use
      const existing = await User.findOne({ where: { email: data.email } });
      if (existing && existing.id !== user.id) throw new BadRequestException("Email is already in use.");
      updateData.email = data.email;
    }

    Object.assign(user, updateData);
    return await user.update();
  }

  @Delete(":id")
  @ApiOperation({
    summary: "Delete user by ID.",
    description: "Permanently deletes a specific user and safely unlinks their remote financial connections. Requires admin privileges.",
  })
  @ApiOkResponse({ description: "User deleted successfully." })
  @ApiUnauthorizedResponse({ description: "User is not authenticated." })
  @ApiNotFoundResponse({ description: "User with the specified Id not found." })
  @AdminGuard.attach()
  @EnabledGuard.attachDemoMode()
  async deleteById(@CurrentUser() currentUser: User, @Param("id") id: string) {
    if (currentUser.id === id) throw new BadRequestException("You cannot delete the admin user.");
    const targetUser = await User.findOne({ where: { id: id } });
    if (!targetUser) throw new NotFoundException(`User with ID ${id} not found.`);
    await this.userService.deleteUser(targetUser);
    return { success: true };
  }

  @Get(":id")
  @ApiOperation({
    summary: "Get user by ID.",
    description: "Retrieves a user's information by their Id. Only provides relevant information.",
  })
  @ApiOkResponse({ description: "User found successfully.", type: UserGetDTO })
  @ApiNotFoundResponse({ description: "User with the specified Id not found." })
  @AuthGuard.attach()
  async getById(@Param("id") id: string) {
    const user = await User.findOne({ where: { id: id } });
    if (user == null) throw new NotFoundException();
    else return UserGetDTO.fromUser(user);
  }

  @Post("create")
  @ApiOperation({
    summary: "Create a new user.",
    description: "Allows for user creation based on either first time setup configuration or OIDC user config.",
  })
  @ApiCreatedResponse({ description: "User created successfully.", type: UserCreationResponse })
  @ApiBadRequestResponse({ description: "New users are not allowed to be created." })
  @AuthGuard.attachOptional()
  @EnabledGuard.attachDemoMode()
  async create(@Body() data: UserCreationRequest, @Req() req: Request) {
    if (!(await this.userService.allowUserCreation())) throw new BadRequestException("New users are not permitted.");
    else {
      try {
        const isFirstUser = (await User.count()) === 0;
        let response: UserCreationResponse;
        if (Configuration.server.auth.type === "oidc") {
          const setup = (req as any).setupUser as UserSetupContext;
          response = await User.createUser({ ...setup, admin: isFirstUser });
        } else response = await User.createUser({ username: data.username, password: data.password, admin: isFirstUser });
        this.logger.log(`New user registered: ${response.username}${isFirstUser ? ". This is the first user and will be registered as Admin." : ""}`);
        return response;
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
    }
  }

  @Post("device/register")
  @ApiOperation({
    summary: "Register a device to a user.",
    description: "Registers a device to the current authenticated user so we can reference it in notification handlers.",
  })
  @ApiOkResponse({ description: "Device registered" })
  @AuthGuard.attach()
  @EnabledGuard.attachDemoMode()
  async registerDevice(@CurrentUser() user: User, @Body() data: RegisterDeviceDto) {
    // Check for either a matching device id or a matching FCM token since device id's can change without changing FCM.
    // Don't scope to user in the event it's a shared device.
    const whereConditions: FindOptionsWhere<UserDevice>[] = [{ deviceId: data.deviceId }];

    // Safety check just in case token is empty
    if (data.token) whereConditions.push({ fcmToken: data.token });

    // Check if this specific token is already registered
    let device = await UserDevice.findOne({ where: whereConditions });

    if (device) {
      // Update existing device info
      device.deviceName = data.deviceName ?? device.deviceName;
      device.deviceId = data.deviceId;
      device.fcmToken = data.token;
      if (data.platform) device.platform = data.platform;
      device.lastSeenAt = new Date();
      device.user = user; // Re-associate in case the user switched accounts
      device = await device.update();
    } else {
      // Create a new device entry
      device = await new UserDevice(user, data.deviceId, data.token, data.platform ?? DevicePlatform.ANDROID, data.deviceName).insert();
    }

    return { success: true, deviceId: device.id };
  }
}
