import { Injectable, Logger } from '@nestjs/common';
import { AgsService } from './ags.service';

/**
 * Listens for grade lifecycle events and auto-pushes to Canvas via AGS.
 *
 * PRD Section 4.1.2:
 *  - "Auto-sync grades to Canvas gradebook — REQUIRED"
 *  - "Push grades on annotation completion, manual instructor action, or AI auto-scoring"
 *  - "NO manual resync required"
 *
 * Any service that creates or updates a grade should call these methods
 * to trigger the automatic Canvas sync.
 */
@Injectable()
export class GradeEventsService {
  private readonly logger = new Logger(GradeEventsService.name);

  constructor(private readonly agsService: AgsService) {}

  /**
   * Called after a grade is created or updated (manual, AI, or auto).
   * Pushes the grade to Canvas in the background — non-blocking.
   */
  async onGradeUpdated(gradeId: string): Promise<void> {
    this.logger.log(`Grade updated: ${gradeId} — pushing to Canvas`);
    try {
      await this.agsService.pushSingleGrade(gradeId);
    } catch (err) {
      this.logger.error(`Auto grade push failed for ${gradeId}`, err);
    }
  }

  /**
   * Called after batch grading (e.g. AI auto-scoring an entire assignment).
   * Pushes all grades for the assignment to Canvas — non-blocking.
   */
  async onBatchGradesUpdated(assignmentId: string): Promise<void> {
    this.logger.log(
      `Batch grades updated for assignment ${assignmentId} — syncing to Canvas`,
    );
    try {
      const result = await this.agsService.syncGrades(assignmentId);
      this.logger.log(
        `Batch sync complete: ${result.synced} synced, ${result.failed} failed`,
      );
    } catch (err) {
      this.logger.error(
        `Auto batch grade sync failed for assignment ${assignmentId}`,
        err,
      );
    }
  }
}
