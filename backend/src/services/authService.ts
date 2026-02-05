import bcrypt from "bcryptjs";

import { UserModel } from "../db/models/User.js";
import { signAccessToken } from "../utils/jwt.js";

export interface RegisterInput {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface MeInput {
  userId: string;
}

export const authService = {
  async register(input: RegisterInput) {
    const existing = await UserModel.findOne({ email: input.email }).lean();
    if (existing) {
      return { message: "Email đã tồn tại." };
    }

    const hashed = await bcrypt.hash(input.password, 10);
    const user = await UserModel.create({
      email: input.email,
      password: hashed,
      firstName: input.firstName || "",
      lastName: input.lastName || ""
    });
    const token = signAccessToken({ userId: String(user._id) });

    return {
      token,
      user: {
        id: String(user._id),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName
      }
    };
  },

  async login(input: LoginInput) {
    const user = await UserModel.findOne({ email: input.email });
    if (!user) return { message: "Email hoặc mật khẩu không đúng." };

    if (!user.password) {
      return { message: "Tài khoản này chưa thiết lập mật khẩu. Vui lòng đăng ký/đặt lại mật khẩu." };
    }

    const ok = await bcrypt.compare(input.password, user.password);
    if (!ok) return { message: "Email hoặc mật khẩu không đúng." };

    const token = signAccessToken({ userId: String(user._id) });
    return {
      token,
      user: {
        id: String(user._id),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName
      }
    };
  },

  async me(input: MeInput) {
    const user = (await UserModel.findById(input.userId).lean()) as any;
    if (!user) return { message: "Không tìm thấy người dùng." };
    return {
      user: {
        id: String(user._id),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName
      }
    };
  }
};


