// import { ARCHIVE_PREFIX } from './Config.js';
// import { Storage } from './SheetStorage.js';
// import { FsrsScheduler } from './SpaceRepetition.js';
// import { DeckService } from './DeckService.js';

class ArchiveManager {
  static assertValidArchiveName(archiveSheetName) {
    const name = String(archiveSheetName ?? '').trim();
    if (!name.startsWith(ARCHIVE_PREFIX)) {
      throw new Error('Invalid archive sheet name.');
    }
    return name;
  }

  static formatArchiveLabel(sheetName) {
    const suffix = sheetName.slice(ARCHIVE_PREFIX.length);
    const m = suffix.match(/^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})(\d{2})(?:_(.*))?$/);
    if (m) {
      const createdAt = `${m[1]} ${m[2]}:${m[3]}`;
      return m[5] ? m[5].replace(/_/g, ' ') : `Backup · ${createdAt}`;
    }
    return suffix;
  }

  static readSummary() {
    const activeReviews = Storage.progress.countActiveReviews();
    const archives = Storage.archives.listRawMeta().map(({ sheetName, reviewCount }) => ({
      sheetName,
      label: ArchiveManager.formatArchiveLabel(sheetName),
      reviewCount
    }));

    archives.sort((a, b) => b.sheetName.localeCompare(a.sheetName));
    return { activeReviews, archives };
  }

  /**
   * Snapshots reviewed progress to a new archive, resets progress metrics to 'new'
   * (preserving `rate`), and returns fresh state.
   */
  static archive(customLabel) {
    return Storage.withLock(() => {
      const stamp = Storage.formatTimestamp(new Date());
      const cleanLabel = String(customLabel ?? '')
        .trim()
        .replace(/[\[\]\*\/\\\?\:]/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 45);

      const baseName = `${ARCHIVE_PREFIX}${stamp}${cleanLabel ? `_${cleanLabel}` : ''}`;
      const { archiveName, archivedCount } = Storage.archives.createFromReviewedProgress(baseName);

      FsrsScheduler.resetAllProgress();
      const { cards } = DeckService.rebuildCache();

      return {
        archiveName,
        archivedCount,
        summary: ArchiveManager.readSummary(),
        cards
      };
    });
  }

  /**
   * Restores an archive back into active progress.
   * `mode`: 'replace' (overwrites all FSRS progress) or 'merge' (keeps whichever state has more reps / newer review).
   */
  static restore(archiveSheetName, mode) {
    const name = ArchiveManager.assertValidArchiveName(archiveSheetName);

    return Storage.withLock(() => {
      const { stateMap: archStates, reviewCount } = Storage.archives.readStateMap(name);
      const nowMs = Date.now();
      FsrsScheduler.syncMissingWords(nowMs);

      Storage.progress.rewriteAllMetrics((rec, rawRow) => {
        const key = rec ? rec.key : `${String(rawRow[0] ?? '').trim()}:${Number(rawRow[1])}`;
        const archSt = archStates.get(key) ?? null;

        let nextSt = null;
        if (mode === 'merge') {
          const curSt = rec ? rec.state : FsrsScheduler.readState(rawRow);
          if (!archSt) {
            nextSt = curSt.reps > 0 ? curSt : null;
          } else if (curSt.reps === 0) {
            nextSt = archSt;
          } else if (archSt.reps > curSt.reps || (archSt.reps === curSt.reps && archSt.lastDttmMs > curSt.lastDttmMs)) {
            nextSt = archSt;
          } else {
            nextSt = curSt;
          }
        } else {
          nextSt = archSt;
        }

        return FsrsScheduler.metrics(nextSt, nowMs);
      });

      Storage.invalidateDeckCache();
      const { cards } = DeckService.rebuildCache();

      return {
        restoredCount: reviewCount,
        summary: ArchiveManager.readSummary(),
        cards
      };
    });
  }

  /**
   * Deletes an archive permanently.
   */
  static remove(archiveSheetName) {
    const name = ArchiveManager.assertValidArchiveName(archiveSheetName);

    return Storage.withLock(() => {
      Storage.archives.remove(name);
      return {
        summary: ArchiveManager.readSummary()
      };
    });
  }
}
