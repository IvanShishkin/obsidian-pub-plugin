export interface PluginSettings {
  apiUrl: string;
  secretKey: string;
  copyToClipboard: boolean;
  showInFileMenu: boolean;
  showInRibbon: boolean;
  maxImageSizeMB: number;  // Maximum size for individual images
}

export const DEFAULT_SETTINGS: PluginSettings = {
  apiUrl: '',
  secretKey: '',
  copyToClipboard: true,
  showInFileMenu: true,
  showInRibbon: true,
  maxImageSizeMB: 5,
};

export interface ImageData {
  filename: string;
  data: string;  // Base64 encoded
  mimeType: string;
}

export interface PublishRequest {
  filename: string;
  content: string;
  password?: string;
  images?: ImageData[];  // Attached images
  metadata: {
    title: string;
    publishedAt: string;
    obsidianPath: string;
  };
}

export interface PublishResponse {
  success: boolean;
  hash: string;
  url: string;
  exists: boolean;
  message?: string;
}

export interface CheckResponse {
  exists: boolean;
  hash?: string;
  url?: string;
  lastUpdated?: string;
}

export interface HistoryEntry {
  id: string;
  filename: string;
  obsidianPath: string;
  hash: string;
  url: string;
  publishedAt: string;
  updatedAt: string;
  hasPassword: boolean;
}

export interface PluginData {
  settings: PluginSettings;
  history: HistoryEntry[];
}
