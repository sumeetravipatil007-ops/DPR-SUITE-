export type EngineerRole =
  | 'Project Coordinator'
  | 'Project Manager'
  | 'Senior Engineer (RCC & Structures)'
  | 'Senior Engineer (Finishes & Quality)'
  | 'Site Engineer'
  | 'Junior Site Engineer'
  | 'Quality QA/QC Engineer'
  | 'Billing & Quantity Surveyor';

export interface User {
  id: string;
  username: string;
  name: string;
  role: EngineerRole | string;
  department?: string;
  radioChannel?: string;
  phone?: string;
  email?: string;
  avatarColor?: string;
  createdAt: string;
}

export interface AuthResponse {
  success: boolean;
  user?: User;
  token?: string;
  error?: string;
}

export interface StoredAuth {
  user: User;
  token: string;
}
