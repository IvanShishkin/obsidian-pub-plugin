import {
  Plugin,
  TFile,
  Notice,
  Menu,
  WorkspaceLeaf,
  addIcon,
  TAbstractFile,
} from 'obsidian';
import {
  PluginSettings,
  DEFAULT_SETTINGS,
  PluginData,
  PublishRequest,
  PublishResponse,
  HistoryEntry,
  ImageData,
} from './types';
import { ApiClient } from './api';
import { HistoryManager, generateId } from './history';
import { SettingsTab } from './settings';
import {
  PublishDialog,
  ResultModal,
  HistoryModal,
} from './modals';

export default class WebPublishPlugin extends Plugin {
  settings: PluginSettings;
  api: ApiClient;
  historyManager: HistoryManager;
  private ribbonIcon: HTMLElement | null = null;

  async onload() {
    await this.loadSettings();

    this.api = new ApiClient(this.settings.apiUrl, this.settings.secretKey);
    this.historyManager = new HistoryManager(
      (await this.loadData())?.history || [],
      () => this.saveData({ settings: this.settings, history: this.historyManager.getAll() })
    );

    this.addSettingTab(new SettingsTab(this.app, this));

    this.addCommand({
      id: 'publish-current-file',
      name: 'Publish current file to web',
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (file && file.extension === 'md') {
          if (!checking) {
            this.openPublishDialog();
          }
          return true;
        }
        return false;
      },
    });

    this.addCommand({
      id: 'view-publish-history',
      name: 'View publication history',
      callback: () => {
        this.openHistoryModal();
      },
    });

    this.addCommand({
      id: 'copy-last-link',
      name: 'Copy last published link',
      callback: () => {
        const latest = this.historyManager.getLatest();
        if (latest) {
          navigator.clipboard.writeText(latest.url);
          new Notice('Link copied to clipboard!');
        } else {
          new Notice('No publications yet');
        }
      },
    });

    if (this.settings.showInRibbon) {
      this.ribbonIcon = this.addRibbonIcon('share', 'Publish to web', () => {
        this.openPublishDialog();
      });
    }

    if (this.settings.showInFileMenu) {
      this.registerEvent(
        this.app.workspace.on('file-menu', (menu: Menu, file: TFile) => {
          if (file instanceof TFile && file.extension === 'md') {
            menu.addItem((item) => {
              item
                .setTitle('Publish to web')
                .setIcon('share')
                .onClick(() => {
                  this.openPublishDialogForFile(file);
                });
            });
          }
        })
      );
    }

    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu: Menu) => {
        const file = this.app.workspace.getActiveFile();
        if (file && file.extension === 'md') {
          menu.addItem((item) => {
            item
              .setTitle('Publish to web')
              .setIcon('share')
              .onClick(() => {
                this.openPublishDialogForFile(file);
              });
          });
        }
      })
    );
  }

  onunload() {
    if (this.ribbonIcon) {
      this.ribbonIcon.remove();
    }
  }

  async loadSettings() {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data?.settings);
  }

  async saveSettings() {
    this.api.updateConfig(this.settings.apiUrl, this.settings.secretKey);
    await this.saveData({
      settings: this.settings,
      history: this.historyManager.getAll(),
    });
  }

  async openPublishDialog() {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== 'md') {
      new Notice('No markdown file is open');
      return;
    }

    await this.openPublishDialogForFile(file);
  }

  async openPublishDialogForFile(file: TFile) {
    if (!this.settings.apiUrl || !this.settings.secretKey) {
      new Notice('Please configure API settings first');
      return;
    }

    const loadingNotice = new Notice('Loading...', 0);

    try {
      // Check local history first
      const historyEntry = this.historyManager.getByPath(file.path);
      
      // Check server status
      const checkResult = await this.api.checkFileExists(file.basename);
      
      loadingNotice.hide();

      const dialog = new PublishDialog(
        this.app,
        file.basename,
        this.settings,
        historyEntry || null,
        checkResult,
        {
          onPublish: async (password?: string) => {
            await this.doPublish(file, null, password);
          },
          onUpdate: async (password?: string) => {
            const hash = historyEntry?.hash || checkResult.hash || null;
            await this.doPublish(file, hash, password);
          },
          onDelete: async () => {
            await this.doUnpublish(file, historyEntry);
          },
        }
      );
      dialog.open();
    } catch (error) {
      loadingNotice.hide();
      new Notice(`Failed to load: ${error.message}`, 5000);
    }
  }

  private async doPublish(
    file: TFile,
    existingHash: string | null,
    password?: string
  ) {
    const loadingNotice = new Notice(existingHash ? 'Updating...' : 'Publishing...', 0);

    try {
      const content = await this.app.vault.read(file);

      // Extract images from the document
      loadingNotice.setMessage('Processing images...');
      const { processedContent, images } = await this.extractImages(content, file);

      if (images.length > 0) {
        loadingNotice.setMessage(`Publishing with ${images.length} image(s)...`);
      }

      const request: PublishRequest = {
        filename: file.basename,
        content: processedContent,
        password: password || undefined,
        images: images.length > 0 ? images : undefined,
        metadata: {
          title: file.basename,
          publishedAt: new Date().toISOString(),
          obsidianPath: file.path,
        },
      };

      let response: PublishResponse;
      if (existingHash) {
        response = await this.api.updateFile(existingHash, request);
      } else {
        response = await this.api.publishFile(request);
      }

      if (!response.success) {
        throw new Error(response.message || 'Operation failed');
      }

      const existingEntry = existingHash
        ? this.historyManager.getByHash(existingHash)
        : null;

      const historyEntry: HistoryEntry = {
        id: existingEntry?.id || generateId(),
        filename: file.basename,
        obsidianPath: file.path,
        hash: response.hash,
        url: response.url,
        publishedAt: existingEntry?.publishedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasPassword: !!password,
      };

      await this.historyManager.addOrUpdate(historyEntry);

      let autoCopied = false;
      if (this.settings.copyToClipboard) {
        try {
          await navigator.clipboard.writeText(response.url);
          autoCopied = true;
        } catch (err) {
          console.error('Failed to copy to clipboard:', err);
        }
      }

      loadingNotice.hide();

      const resultModal = new ResultModal(
        this.app,
        response,
        autoCopied,
        !!password,
        !!existingHash
      );
      resultModal.open();
    } catch (error) {
      loadingNotice.hide();
      new Notice(`Failed: ${error.message}`, 5000);
      throw error;
    }
  }

  private async doUnpublish(file: TFile, historyEntry: HistoryEntry | null | undefined) {
    if (!historyEntry) {
      new Notice('No publication found to remove');
      return;
    }

    const loadingNotice = new Notice('Unpublishing...', 0);

    try {
      const result = await this.api.deletePublication(historyEntry.hash);
      
      if (result.success) {
        await this.historyManager.remove(historyEntry.id);
        loadingNotice.hide();
        new Notice('Publication removed successfully');
      } else {
        throw new Error(result.message || 'Failed to unpublish');
      }
    } catch (error) {
      loadingNotice.hide();
      // Even if server deletion fails, remove from local history
      await this.historyManager.remove(historyEntry.id);
      new Notice(`Removed from history. Server: ${error.message}`, 5000);
    }
  }

  openHistoryModal() {
    const modal = new HistoryModal(
      this.app,
      this.historyManager,
      (path: string) => {
        const file = this.app.vault.getAbstractFileByPath(path);
        if (file instanceof TFile) {
          this.app.workspace.getLeaf().openFile(file);
        } else {
          new Notice('File not found in vault');
        }
      }
    );
    modal.open();
  }

  private async extractImages(content: string, file: TFile): Promise<{ 
    processedContent: string; 
    images: ImageData[] 
  }> {
    const images: ImageData[] = [];
    const imageMap: Map<string, string> = new Map();
    
    // Regex patterns for different image syntaxes in Obsidian
    const patterns = [
      // Standard markdown: ![alt](path)
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      // Obsidian wiki links: ![[image.png]]
      /!\[\[([^\]]+)\]\]/g,
    ];

    let processedContent = content;

    // Extract all image references
    const imageRefs: Set<string> = new Set();

    for (const pattern of patterns) {
      let match;
      const regex = new RegExp(pattern.source, pattern.flags);
      while ((match = regex.exec(content)) !== null) {
        // For standard markdown, path is in group 2; for wiki links, it's in group 1
        const imagePath = match[2] || match[1];
        if (imagePath && !imagePath.startsWith('http://') && !imagePath.startsWith('https://')) {
          imageRefs.add(imagePath);
        }
      }
    }

    // Process each unique image
    for (const imagePath of imageRefs) {
      try {
        const imageFile = await this.resolveImageFile(imagePath, file);
        if (imageFile) {
          const imageData = await this.readImageAsBase64(imageFile);
          if (imageData) {
            // Generate a unique filename for the server
            const serverFilename = `${Date.now()}-${imageFile.name}`;
            imageMap.set(imagePath, serverFilename);
            images.push({
              filename: serverFilename,
              data: imageData.data,
              mimeType: imageData.mimeType,
            });
          }
        }
      } catch (error) {
        console.error(`Failed to process image ${imagePath}:`, error);
      }
    }

    // Replace image references in content with server URLs
    // The server will serve images at /p/:hash/images/:filename
    for (const [originalPath, serverFilename] of imageMap) {
      // Replace standard markdown syntax
      const mdPattern = new RegExp(
        `!\\[([^\\]]*)\\]\\(${this.escapeRegex(originalPath)}\\)`,
        'g'
      );
      processedContent = processedContent.replace(
        mdPattern,
        `![$1](./images/${serverFilename})`
      );

      // Replace Obsidian wiki link syntax
      const wikiPattern = new RegExp(
        `!\\[\\[${this.escapeRegex(originalPath)}\\]\\]`,
        'g'
      );
      processedContent = processedContent.replace(
        wikiPattern,
        `![${serverFilename}](./images/${serverFilename})`
      );

      // Also handle wiki links with display text: ![[image.png|alt text]]
      const wikiWithAltPattern = new RegExp(
        `!\\[\\[${this.escapeRegex(originalPath)}\\|([^\\]]+)\\]\\]`,
        'g'
      );
      processedContent = processedContent.replace(
        wikiWithAltPattern,
        `![$1](./images/${serverFilename})`
      );
    }

    return { processedContent, images };
  }

  private async resolveImageFile(imagePath: string, sourceFile: TFile): Promise<TFile | null> {
    // Try to resolve the image path relative to the source file
    const resolvedPath = this.app.metadataCache.getFirstLinkpathDest(
      imagePath,
      sourceFile.path
    );

    if (resolvedPath instanceof TFile) {
      return resolvedPath;
    }

    // Try as absolute path from vault root
    const absoluteFile = this.app.vault.getAbstractFileByPath(imagePath);
    if (absoluteFile instanceof TFile) {
      return absoluteFile;
    }

    // Try common image extensions if not specified
    if (!imagePath.includes('.')) {
      const extensions = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
      for (const ext of extensions) {
        const withExt = `${imagePath}.${ext}`;
        const file = this.app.metadataCache.getFirstLinkpathDest(withExt, sourceFile.path);
        if (file instanceof TFile) {
          return file;
        }
      }
    }

    return null;
  }

  private async readImageAsBase64(file: TFile): Promise<{ data: string; mimeType: string } | null> {
    const supportedTypes: Record<string, string> = {
      'png': 'image/png',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'gif': 'image/gif',
      'webp': 'image/webp',
      'svg': 'image/svg+xml',
      'bmp': 'image/bmp',
    };

    const ext = file.extension.toLowerCase();
    const mimeType = supportedTypes[ext];

    if (!mimeType) {
      console.warn(`Unsupported image type: ${ext}`);
      return null;
    }

    // Check file size
    const maxSizeBytes = this.settings.maxImageSizeMB * 1024 * 1024;
    if (file.stat.size > maxSizeBytes) {
      new Notice(`Image ${file.name} exceeds ${this.settings.maxImageSizeMB}MB limit, skipping`);
      console.warn(`Image ${file.name} is too large: ${(file.stat.size / 1024 / 1024).toFixed(2)}MB`);
      return null;
    }

    try {
      const arrayBuffer = await this.app.vault.readBinary(file);
      const base64 = this.arrayBufferToBase64(arrayBuffer);
      return { data: base64, mimeType };
    } catch (error) {
      console.error(`Failed to read image ${file.path}:`, error);
      return null;
    }
  }

  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  private escapeRegex(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
