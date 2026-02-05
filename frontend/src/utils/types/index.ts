export type Role = 'user' | 'assistant';

export interface Message {
  role: Role;
  content: string;
  timestamp?: string;
  id?: string;
}

export interface User {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  createdAt?: string;
}

export interface ChatHistory {
  id: string;
  userId: string;
  createdAt: string;
  updatedAt?: string;
  messages: Message[];
  title?: string | null;
  pinned?: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}