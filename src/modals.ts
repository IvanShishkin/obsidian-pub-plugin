import { App, Modal, Setting, Notice, TFile } from 'obsidian';
import { PluginSettings, CheckResponse, PublishResponse, HistoryEntry } from './types';
import { HistoryManager } from './history';

export class PublishDialog extends Modal {
  private filename: string;
  private settings: PluginSettings;
  private historyEntry: HistoryEntry | null;
  private checkResult: CheckResponse;
  private onPublish: (password?: string) => Promise<void>;
  private onUpdate: (password?: string) => Promise<void>;
  private onDelete: () => Promise<void>;

  constructor(
      app: App,
      filename: string,
      settings: PluginSettings,
      historyEntry: HistoryEntry | null,
      checkResult: CheckResponse,
      callbacks: {
        onPublish: (password?: string) => Promise<void>;
        onUpdate: (password?: string) => Promise<void>;
        onDelete: () => Promise<void>;
      }
  ) {
    super(app);
    this.filename = filename;
    this.settings = settings;
    this.historyEntry = historyEntry;
    this.checkResult = checkResult;
    this.onPublish = callbacks.onPublish;
    this.onUpdate = callbacks.onUpdate;
    this.onDelete = callbacks.onDelete;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('publish-dialog');

    if (this.historyEntry || this.checkResult.exists) {
      this.renderPublishedView();
    } else {
      this.renderNewPublishView();
    }
  }

  private setupPasswordInput(textComponent: any) {
    const inputEl = textComponent.inputEl;

    // Предотвращаем перехват событий клавиатуры Obsidian
    inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
      e.stopPropagation();
    });

    inputEl.addEventListener('keypress', (e: KeyboardEvent) => {
      e.stopPropagation();
    });

    inputEl.addEventListener('keyup', (e: KeyboardEvent) => {
      e.stopPropagation();
    });
  }

  private renderPublishedView() {
    const { contentEl } = this;

    contentEl.createEl('h2', { text: 'Web Publication' });
    contentEl.createEl('p', { text: this.filename, cls: 'filename' });

    // Status indicator
    const statusEl = contentEl.createDiv({ cls: 'status-published' });
    statusEl.createEl('span', { text: 'Published', cls: 'status-badge' });

    // URL display
    const url = this.historyEntry?.url || this.checkResult.url || '';
    if (url) {
      const urlContainer = contentEl.createDiv({ cls: 'url-container' });
      urlContainer.createEl('label', { text: 'Public URL:' });
      const urlDisplay = urlContainer.createDiv({ cls: 'url-display' });
      urlDisplay.createEl('code', { text: url });

      const urlActions = urlContainer.createDiv({ cls: 'url-actions' });

      const copyBtn = urlActions.createEl('button', { text: 'Copy', cls: 'copy-btn' });
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(url);
        copyBtn.textContent = 'Copied!';
        copyBtn.addClass('copied');
        setTimeout(() => {
          copyBtn.textContent = 'Copy';
          copyBtn.removeClass('copied');
        }, 2000);
      });

      const openBtn = urlActions.createEl('button', { text: 'Open' });
      openBtn.addEventListener('click', () => {
        window.open(url, '_blank');
      });
    }

    // Publication info
    if (this.historyEntry) {
      const infoEl = contentEl.createDiv({ cls: 'publication-info' });
      infoEl.createEl('div', {
        text: `Published: ${new Date(this.historyEntry.publishedAt).toLocaleString()}`,
      });
      if (this.historyEntry.publishedAt !== this.historyEntry.updatedAt) {
        infoEl.createEl('div', {
          text: `Last updated: ${new Date(this.historyEntry.updatedAt).toLocaleString()}`,
        });
      }
      if (this.historyEntry.hasPassword) {
        infoEl.createEl('div', { text: 'Password protected', cls: 'password-status' });
      }
    }

    // Update section
    contentEl.createEl('h3', { text: 'Update Publication' });

    let usePassword = false;
    let passwordValue = '';

    new Setting(contentEl)
        .setName('Set/Change password')
        .setDesc('Protect this publication with a password')
        .addToggle(toggle => {
          toggle.setValue(false).onChange(value => {
            usePassword = value;
            passwordSetting.settingEl.style.display = value ? 'flex' : 'none';
          });
        });

    const passwordSetting = new Setting(contentEl)
        .setName('Password')
        .addText(text => {
          text.inputEl.type = 'password';
          text.inputEl.placeholder = 'Enter password (empty to remove)';
          text.onChange(value => {
            passwordValue = value;
          });
          this.setupPasswordInput(text);
        });
    passwordSetting.settingEl.style.display = 'none';

    // Action buttons
    const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

    const updateBtn = buttonContainer.createEl('button', {
      text: 'Update Content',
      cls: 'mod-cta',
    });
    updateBtn.addEventListener('click', async () => {
      updateBtn.textContent = 'Updating...';
      updateBtn.setAttr('disabled', 'true');
      try {
        const password = usePassword ? passwordValue : undefined;
        await this.onUpdate(password);
        this.close();
      } catch (e) {
        updateBtn.textContent = 'Update Content';
        updateBtn.removeAttribute('disabled');
      }
    });

    const deleteBtn = buttonContainer.createEl('button', {
      text: 'Unpublish',
      cls: 'mod-warning',
    });
    deleteBtn.addEventListener('click', async () => {
      if (confirm('Are you sure you want to unpublish this file?')) {
        await this.onDelete();
        this.close();
      }
    });

    const closeBtn = buttonContainer.createEl('button', { text: 'Close' });
    closeBtn.addEventListener('click', () => this.close());
  }

  private renderNewPublishView() {
    const { contentEl } = this;

    contentEl.createEl('h2', { text: 'Publish to Web' });
    contentEl.createEl('p', { text: this.filename, cls: 'filename' });

    // Status indicator
    const statusEl = contentEl.createDiv({ cls: 'status-not-published' });
    statusEl.createEl('span', { text: 'Not published', cls: 'status-badge' });

    contentEl.createEl('p', {
      text: 'This file has not been published yet. Create a public link to share it.',
      cls: 'description',
    });

    // Password protection
    let usePassword = false;
    let passwordValue = '';

    new Setting(contentEl)
        .setName('Protect with password')
        .setDesc('Require a password to view this publication')
        .addToggle(toggle => {
          toggle.setValue(false).onChange(value => {
            usePassword = value;
            passwordSetting.settingEl.style.display = value ? 'flex' : 'none';
          });
        });

    const passwordSetting = new Setting(contentEl)
        .setName('Password')
        .addText(text => {
          text.inputEl.type = 'password';
          text.inputEl.placeholder = 'Enter password';
          text.onChange(value => {
            passwordValue = value;
          });
          this.setupPasswordInput(text);
        });
    passwordSetting.settingEl.style.display = 'none';

    // Action buttons
    const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

    const publishBtn = buttonContainer.createEl('button', {
      text: 'Publish',
      cls: 'mod-cta',
    });
    publishBtn.addEventListener('click', async () => {
      publishBtn.textContent = 'Publishing...';
      publishBtn.setAttr('disabled', 'true');
      try {
        const password = usePassword ? passwordValue : undefined;
        await this.onPublish(password);
        this.close();
      } catch (e) {
        publishBtn.textContent = 'Publish';
        publishBtn.removeAttribute('disabled');
      }
    });

    const cancelBtn = buttonContainer.createEl('button', { text: 'Cancel' });
    cancelBtn.addEventListener('click', () => this.close());
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
}

export class ResultModal extends Modal {
  private response: PublishResponse;
  private autoCopied: boolean;
  private hasPassword: boolean;
  private isUpdate: boolean;

  constructor(
      app: App,
      response: PublishResponse,
      autoCopied: boolean,
      hasPassword: boolean = false,
      isUpdate: boolean = false
  ) {
    super(app);
    this.response = response;
    this.autoCopied = autoCopied;
    this.hasPassword = hasPassword;
    this.isUpdate = isUpdate;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('result-modal');

    if (this.response.success) {
      const title = this.isUpdate ? 'Updated Successfully!' : 'Published Successfully!';
      contentEl.createEl('h2', { text: title });
    } else {
      contentEl.createEl('h2', { text: 'Operation Failed' });
    }

    if (this.response.message) {
      contentEl.createEl('p', { text: this.response.message });
    }

    if (this.response.url) {
      contentEl.createEl('p', { text: 'Your publication is available at:' });

      const urlDisplay = contentEl.createDiv({ cls: 'url-display' });
      urlDisplay.createEl('code', { text: this.response.url });

      if (this.autoCopied) {
        contentEl.createEl('p', { text: 'Link copied to clipboard!', cls: 'auto-copied-notice' });
      }

      if (this.hasPassword) {
        contentEl.createEl('p', {
          text: 'This publication is password protected. Share the password separately!',
          cls: 'password-reminder',
        });
      }

      const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });

      const copyButton = buttonContainer.createEl('button', {
        text: 'Copy Link',
        cls: 'copy-button',
      });
      copyButton.addEventListener('click', async () => {
        await navigator.clipboard.writeText(this.response.url);
        copyButton.textContent = 'Copied!';
        copyButton.addClass('copied');
        setTimeout(() => {
          copyButton.textContent = 'Copy Link';
          copyButton.removeClass('copied');
        }, 2000);
      });

      const openButton = buttonContainer.createEl('button', {
        text: 'Open in Browser',
      });
      openButton.addEventListener('click', () => {
        window.open(this.response.url, '_blank');
      });

      const closeButton = buttonContainer.createEl('button', {
        text: 'Close',
      });
      closeButton.addEventListener('click', () => this.close());
    } else {
      const closeButton = contentEl.createEl('button', {
        text: 'Close',
      });
      closeButton.addEventListener('click', () => this.close());
    }
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
}

export class HistoryModal extends Modal {
  private historyManager: HistoryManager;
  private onNavigateToFile: (path: string) => void;
  private searchInput: HTMLInputElement;
  private listContainer: HTMLElement;

  constructor(
      app: App,
      historyManager: HistoryManager,
      onNavigateToFile: (path: string) => void
  ) {
    super(app);
    this.historyManager = historyManager;
    this.onNavigateToFile = onNavigateToFile;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('history-modal');

    contentEl.createEl('h2', { text: 'Publication History' });

    const searchContainer = contentEl.createDiv({ cls: 'search-container' });
    this.searchInput = searchContainer.createEl('input', {
      type: 'text',
      placeholder: 'Search by filename or path...',
      cls: 'search-input',
    });
    this.searchInput.addEventListener('input', () => this.renderList());

    const actionsContainer = contentEl.createDiv({ cls: 'history-actions' });

    const exportButton = actionsContainer.createEl('button', {
      text: 'Export History',
    });
    exportButton.addEventListener('click', () => this.exportHistory());

    const clearButton = actionsContainer.createEl('button', {
      text: 'Clear History',
      cls: 'mod-warning',
    });
    clearButton.addEventListener('click', () => this.confirmClearHistory());

    this.listContainer = contentEl.createDiv({ cls: 'history-list' });
    this.renderList();

    const closeButton = contentEl.createDiv({ cls: 'modal-button-container' }).createEl('button', {
      text: 'Close',
    });
    closeButton.addEventListener('click', () => this.close());
  }

  private renderList() {
    this.listContainer.empty();

    const query = this.searchInput.value;
    const entries = query ? this.historyManager.search(query) : this.historyManager.getAll();

    if (entries.length === 0) {
      this.listContainer.createEl('p', {
        text: query ? 'No matching publications found.' : 'No publications yet.',
        cls: 'empty-message',
      });
      return;
    }

    entries.forEach(entry => {
      const item = this.listContainer.createDiv({ cls: 'history-item' });

      const info = item.createDiv({ cls: 'history-info' });

      const titleRow = info.createDiv({ cls: 'title-row' });
      titleRow.createEl('strong', { text: entry.filename });
      if (entry.hasPassword) {
        titleRow.createSpan({ text: ' [Protected]', cls: 'password-icon' });
      }

      info.createEl('div', {
        text: entry.obsidianPath,
        cls: 'path',
      });

      const dateInfo = info.createDiv({ cls: 'date-info' });
      dateInfo.createEl('span', {
        text: `Published: ${new Date(entry.publishedAt).toLocaleDateString()}`,
      });
      if (entry.publishedAt !== entry.updatedAt) {
        dateInfo.createEl('span', {
          text: ` - Updated: ${new Date(entry.updatedAt).toLocaleDateString()}`,
        });
      }

      const actions = item.createDiv({ cls: 'actions' });

      const copyBtn = actions.createEl('button', {
        text: 'Copy',
        attr: { title: 'Copy link' },
      });
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(entry.url);
        new Notice('Link copied to clipboard!');
      });

      const openBtn = actions.createEl('button', {
        text: 'Open',
        attr: { title: 'Open in browser' },
      });
      openBtn.addEventListener('click', () => {
        window.open(entry.url, '_blank');
      });

      const navigateBtn = actions.createEl('button', {
        text: 'File',
        attr: { title: 'Go to file' },
      });
      navigateBtn.addEventListener('click', () => {
        this.onNavigateToFile(entry.obsidianPath);
        this.close();
      });

      const deleteBtn = actions.createEl('button', {
        text: 'Remove',
        attr: { title: 'Remove from history' },
        cls: 'delete-button',
      });
      deleteBtn.addEventListener('click', async () => {
        await this.historyManager.remove(entry.id);
        this.renderList();
        new Notice('Removed from history');
      });
    });
  }

  private async exportHistory() {
    const data = this.historyManager.export();
    await navigator.clipboard.writeText(data);
    new Notice('History exported to clipboard!');
  }

  private confirmClearHistory() {
    const confirmModal = new Modal(this.app);
    confirmModal.contentEl.createEl('h3', { text: 'Clear History?' });
    confirmModal.contentEl.createEl('p', {
      text: 'This will remove all publication history. This action cannot be undone.',
    });

    const buttonContainer = confirmModal.contentEl.createDiv({ cls: 'modal-button-container' });

    const confirmButton = buttonContainer.createEl('button', {
      text: 'Clear All',
      cls: 'mod-warning',
    });
    confirmButton.addEventListener('click', async () => {
      await this.historyManager.clear();
      this.renderList();
      confirmModal.close();
      new Notice('History cleared');
    });

    const cancelButton = buttonContainer.createEl('button', {
      text: 'Cancel',
    });
    cancelButton.addEventListener('click', () => confirmModal.close());

    confirmModal.open();
  }

  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
}