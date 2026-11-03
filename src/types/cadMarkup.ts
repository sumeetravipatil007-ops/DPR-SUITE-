import { CadPoint } from './cad';

export type CadMarkupType =
  | 'text'
  | 'line'
  | 'leader'
  | 'rect'
  | 'circle'
  | 'cloud'
  | 'photo'
  | 'voice'
  | 'flag';

export interface CadMarkup {
  id: string;
  type: CadMarkupType;
  createdAt: string;
  author?: string;
  color: string;
  lineWidth?: number;
  points: CadPoint[]; // in CAD world coordinates
  text?: string;
  fontSize?: number;
  radius?: number;
  attachmentUrl?: string; // base64 data url or blob
  attachmentName?: string;
  audioDurationSec?: number;
  flagStatus?: 'open' | 'resolved' | 'critical';
  resolved?: boolean;
}
