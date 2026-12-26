export type UnsubscribeCallback = () => void;

export interface YTScorePayload {
  value: number;
}

export interface YTOpenContentPayload {
  id: string;
  contentType?: 0 | 1;
}

export interface YTGameSDK {
  readonly SDK_VERSION?: string;
  readonly IN_PLAYABLES_ENV?: boolean;
  readonly game: {
    firstFrameReady(): void;
    gameReady(): void;
    saveData(data: string): Promise<void>;
    loadData(): Promise<string>;
    onGameDataAvailable?(callback: (data: unknown) => void): UnsubscribeCallback;
    shareInviteCode?(code: string): Promise<void>;
  };
  readonly system: {
    isAudioEnabled(): boolean;
    onAudioEnabledChange(callback: (isAudioEnabled: boolean) => void): UnsubscribeCallback;
    onPause(callback: () => void): UnsubscribeCallback;
    onResume(callback: () => void): UnsubscribeCallback;
    getLanguage(): Promise<string>;
  };
  readonly engagement: {
    sendScore(score: YTScorePayload): Promise<void>;
    openYTContent?(content: YTOpenContentPayload): Promise<void>;
  };
  readonly health?: {
    logError(): void;
    logWarning(): void;
  };
}

declare global {
  interface Window {
    ytgame?: YTGameSDK;
  }
}

export {};
