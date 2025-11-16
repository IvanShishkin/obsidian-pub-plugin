import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import { PluginSettings } from './types';
import WebPublishPlugin from './main';

export class SettingsTab extends PluginSettingTab {
  plugin: WebPublishPlugin;

  constructor(app: App, plugin: WebPublishPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl('h2', { text: 'Web Publish Settings' });

    new Setting(containerEl)
      .setName('API URL')
      .setDesc('The URL of your publishing server API')
      .addText(text => text
        .setPlaceholder('https://your-server.com/api')
        .setValue(this.plugin.settings.apiUrl)
        .onChange(async (value) => {
          this.plugin.settings.apiUrl = value;
          await this.plugin.saveSettings();
        }));

    const secretKeySetting = new Setting(containerEl)
      .setName('Secret Key')
      .setDesc('Your authentication key for the server')
      .addText(text => {
        text.inputEl.type = 'password';
        text.inputEl.style.width = '250px';
        text
          .setPlaceholder('Enter your secret key')
          .setValue(this.plugin.settings.secretKey)
          .onChange(async (value) => {
            this.plugin.settings.secretKey = value;
            await this.plugin.saveSettings();
          });
      });

    secretKeySetting.addButton(button => {
      button
        .setButtonText('Show')
        .onClick(() => {
          const input = secretKeySetting.controlEl.querySelector('input') as HTMLInputElement;
          if (input.type === 'password') {
            input.type = 'text';
            button.setButtonText('Hide');
          } else {
            input.type = 'password';
            button.setButtonText('Show');
          }
        });
    });

    containerEl.createEl('h3', { text: 'Behavior' });

    new Setting(containerEl)
      .setName('Auto-copy link')
      .setDesc('Automatically copy the published link to clipboard')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.copyToClipboard)
        .onChange(async (value) => {
          this.plugin.settings.copyToClipboard = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName('Show in file menu')
      .setDesc('Add "Publish to web" option in file context menu')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showInFileMenu)
        .onChange(async (value) => {
          this.plugin.settings.showInFileMenu = value;
          await this.plugin.saveSettings();
          new Notice('Restart Obsidian to apply this change');
        }));

    new Setting(containerEl)
      .setName('Show in ribbon')
      .setDesc('Show publish button in the left ribbon')
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.showInRibbon)
        .onChange(async (value) => {
          this.plugin.settings.showInRibbon = value;
          await this.plugin.saveSettings();
          new Notice('Restart Obsidian to apply this change');
        }));

    new Setting(containerEl)
      .setName('Max image size (MB)')
      .setDesc('Maximum size for individual images to include in publication')
      .addSlider(slider => slider
        .setLimits(1, 20, 1)
        .setValue(this.plugin.settings.maxImageSizeMB)
        .setDynamicTooltip()
        .onChange(async (value) => {
          this.plugin.settings.maxImageSizeMB = value;
          await this.plugin.saveSettings();
        }));

    containerEl.createEl('h3', { text: 'Actions' });

    new Setting(containerEl)
      .setName('Test Connection')
      .setDesc('Verify that the plugin can connect to your server')
      .addButton(button => button
        .setButtonText('Test')
        .onClick(async () => {
          if (!this.plugin.settings.apiUrl || !this.plugin.settings.secretKey) {
            new Notice('Please enter API URL and Secret Key first');
            return;
          }

          button.setButtonText('Testing...');
          button.setDisabled(true);

          const result = await this.plugin.api.checkConnection();
          
          if (result.success) {
            new Notice(`✓ ${result.message}`, 5000);
          } else {
            new Notice(`✗ ${result.message}`, 5000);
          }

          button.setButtonText('Test');
          button.setDisabled(false);
        }));

    new Setting(containerEl)
      .setName('View History')
      .setDesc(`You have ${this.plugin.historyManager.getCount()} publications`)
      .addButton(button => button
        .setButtonText('Open History')
        .onClick(() => {
          this.plugin.openHistoryModal();
        }));
  }
}
