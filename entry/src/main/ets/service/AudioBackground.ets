import { avSession } from '@kit.AVSessionKit';
import { backgroundTaskManager } from '@kit.BackgroundTasksKit';
import { wantAgent } from '@kit.AbilityKit';
import { deviceInfo } from '@kit.BasicServicesKit';
import { Library } from './Library';

/** One media session per narration, retained across all sentence players. */
export class AudioBackground {
  private static session?: avSession.AVSession;
  private static running: boolean = false;
  private static generation: number = 0;
  private static queue: Promise<void> = Promise.resolve();

  // API20 supports only one continuous task per UIAbility. Serialize native
  // start/stop, invalidating callbacks immediately even while an API awaits.
  private static enqueue(action: () => Promise<void>): Promise<void> {
    const task = AudioBackground.queue.then(action);
    AudioBackground.queue = task.catch(() => {});
    return task;
  }

  static start(bookId: string, title: string, pause: () => void, resume: () => void): Promise<void> {
    const generation = ++AudioBackground.generation;
    return AudioBackground.enqueue(async (): Promise<void> => {
      if (generation !== AudioBackground.generation) { return; }
      await AudioBackground.release();
      if (generation !== AudioBackground.generation) { return; }
      if (AudioBackground.running) { throw new Error('Previous playback task has not stopped'); }
      let completed = false;
      try {
        const session = await avSession.createAVSession(Library.context, '阅听', 'audio');
        AudioBackground.session = session;
        if (generation !== AudioBackground.generation) { return; }
        session.on('pause', (): void => { if (generation === AudioBackground.generation) { pause(); } });
        session.on('play', (): void => { if (generation === AudioBackground.generation) { resume(); } });
        session.on('stop', (): void => { if (generation === AudioBackground.generation) { pause(); } });
        await session.activate();
        if (generation !== AudioBackground.generation) { return; }
        if (deviceInfo.sdkApiVersion >= 24) {
          try { await session.setBackgroundPlayMode(avSession.BackgroundPlayMode.ENABLE_BACKGROUND_PLAY); } catch (_) { /* audio session default is enabled */ }
        }
        if (generation !== AudioBackground.generation) { return; }
        await session.setAVMetadata({ assetId: bookId, title: title, artist: '页音' });
        if (generation !== AudioBackground.generation) { return; }
        await session.setAVPlaybackState({ state: avSession.PlaybackState.PLAYBACK_STATE_PLAY });
        if (generation !== AudioBackground.generation) { return; }
        completed = await AudioBackground.ensureTask(generation);
      } finally {
        if (!completed) { await AudioBackground.release(); }
      }
    });
  }

  // Keep AVSession across an interruption, but release the playback continuous
  // task while audio is paused. Reacquire it before resuming actual audio.
  private static async ensureTask(generation: number): Promise<boolean> {
    if (generation !== AudioBackground.generation || !AudioBackground.session) { return false; }
    if (AudioBackground.running) { return true; }
    const agent = await wantAgent.getWantAgent({ wants: [{ bundleName: 'com.yueting.reader', abilityName: 'EntryAbility' }], operationType: wantAgent.OperationType.START_ABILITY, requestCode: 0, wantAgentFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG] });
    if (generation !== AudioBackground.generation) { return false; }
    await backgroundTaskManager.startBackgroundRunning(Library.context, backgroundTaskManager.BackgroundMode.AUDIO_PLAYBACK, agent);
    AudioBackground.running = true;
    if (generation !== AudioBackground.generation) { await AudioBackground.releaseTask(); return false; }
    return true;
  }
  static prepareResume(): Promise<boolean> {
    const generation = AudioBackground.generation;
    let ready = false;
    return AudioBackground.enqueue(async (): Promise<void> => {
      ready = await AudioBackground.ensureTask(generation);
    }).then((): boolean => ready && generation === AudioBackground.generation);
  }
  static setPlaying(playing: boolean): Promise<void> {
    const generation = AudioBackground.generation;
    return AudioBackground.enqueue(async (): Promise<void> => {
      const session = AudioBackground.session;
      if (!session || generation !== AudioBackground.generation) { return; }
      if (playing && !(await AudioBackground.ensureTask(generation))) { return; }
      if (generation !== AudioBackground.generation) { return; }
      try {
        await session.setAVPlaybackState({ state: playing ? avSession.PlaybackState.PLAYBACK_STATE_PLAY : avSession.PlaybackState.PLAYBACK_STATE_PAUSE });
      } finally {
        if (!playing) { await AudioBackground.releaseTask(); }
      }
    });
  }

  static stop(): Promise<void> {
    ++AudioBackground.generation;
    return AudioBackground.enqueue((): Promise<void> => AudioBackground.release());
  }

  private static async releaseTask(): Promise<void> {
    if (AudioBackground.running) {
      try { await backgroundTaskManager.stopBackgroundRunning(Library.context); }
      catch (error) {
        // A system-canceled task may make stop report an error. Only clear the
        // local lease when the native query proves no task remains.
        const tasks = await backgroundTaskManager.getAllContinuousTasks(Library.context);
        if (tasks.length > 0) { throw new Error((error as Error).message); }
      }
      AudioBackground.running = false;
    }
  }
  private static async release(): Promise<void> {
    try { await AudioBackground.releaseTask(); } catch (_) { console.warn('Audio background stop failed'); }
    const session = AudioBackground.session; AudioBackground.session = undefined;
    if (session) {
      try { await session.deactivate(); } catch (_) {}
      // Failure to deactivate must not skip destroy.
      try { await session.destroy(); } catch (_) { console.warn('Audio session destroy failed'); }
    }
  }
}
