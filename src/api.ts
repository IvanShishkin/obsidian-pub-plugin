import { requestUrl, RequestUrlParam } from 'obsidian';
import { PublishRequest, PublishResponse, CheckResponse } from './types';

export class ApiClient {
  private apiUrl: string;
  private secretKey: string;
  private timeout: number = 30000;

  constructor(apiUrl: string, secretKey: string) {
    this.apiUrl = apiUrl.replace(/\/$/, '');
    this.secretKey = secretKey;
  }

  updateConfig(apiUrl: string, secretKey: string) {
    this.apiUrl = apiUrl.replace(/\/$/, '');
    this.secretKey = secretKey;
  }

  private getHeaders(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.secretKey}`,
      'Content-Type': 'application/json',
    };
  }

  private async request<T>(endpoint: string, options: Partial<RequestUrlParam> = {}): Promise<T> {
    const url = `${this.apiUrl}${endpoint}`;
    
    try {
      const response = await requestUrl({
        url,
        headers: this.getHeaders(),
        throw: false,
        ...options,
      });

      if (response.status >= 400) {
        if (response.status === 401) {
          throw new Error('Authentication failed. Please check your secret key.');
        } else if (response.status === 404) {
          throw new Error('Endpoint not found. Please check your API URL.');
        } else if (response.status === 413) {
          throw new Error('File size exceeds server limit.');
        } else if (response.status >= 500) {
          throw new Error('Server error. Please try again later.');
        } else {
          const errorMessage = response.json?.message || response.text || 'Unknown error';
          throw new Error(`Request failed: ${errorMessage}`);
        }
      }

      return response.json as T;
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('net::ERR_CONNECTION_REFUSED') || 
            error.message.includes('ECONNREFUSED')) {
          throw new Error('Server is not responding. Please check if the server is running.');
        } else if (error.message.includes('net::ERR_INTERNET_DISCONNECTED') ||
                   error.message.includes('ENETUNREACH')) {
          throw new Error('No internet connection.');
        } else if (error.message.includes('timeout') || error.message.includes('ETIMEDOUT')) {
          throw new Error('Request timed out. Please try again.');
        }
        throw error;
      }
      throw new Error('An unexpected error occurred.');
    }
  }

  async checkConnection(): Promise<{ success: boolean; message: string }> {
    try {
      const result = await this.request<{ status: string; message?: string }>('/health', {
        method: 'GET',
      });
      return {
        success: true,
        message: result.message || 'Connection successful',
      };
    } catch (error) {
      if (error instanceof Error) {
        return {
          success: false,
          message: error.message,
        };
      }
      return {
        success: false,
        message: 'Connection failed',
      };
    }
  }

  async checkFileExists(filename: string): Promise<CheckResponse> {
    try {
      return await this.request<CheckResponse>(`/check/${encodeURIComponent(filename)}`, {
        method: 'GET',
      });
    } catch (error) {
      return { exists: false };
    }
  }

  async publishFile(request: PublishRequest): Promise<PublishResponse> {
    return await this.request<PublishResponse>('/publish', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async updateFile(hash: string, request: PublishRequest): Promise<PublishResponse> {
    return await this.request<PublishResponse>(`/update/${hash}`, {
      method: 'PUT',
      body: JSON.stringify(request),
    });
  }

  async deletePublication(hash: string): Promise<{ success: boolean; message?: string }> {
    return await this.request<{ success: boolean; message?: string }>(`/delete/${hash}`, {
      method: 'DELETE',
    });
  }
}
