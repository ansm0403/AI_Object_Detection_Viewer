package viewer.replay.playback;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/** The day's limit on what the server sends: a counter and a calendar day. No threads, no clock. */
class DailyBudgetTest {

  private final AtomicReference<LocalDate> today = new AtomicReference<>(LocalDate.of(2026, 12, 9));

  private DailyBudget budget(long limitBytes) {
    return new DailyBudget(limitBytes, today::get);
  }

  @Test
  void withoutALimitItIsNeverUsedUp() {
    DailyBudget budget = budget(0);
    budget.add(Long.MAX_VALUE / 2);
    assertThat(budget.exhausted()).isFalse();
    assertThat(budget.limitBytes()).isZero();
  }

  @Test
  void aNegativeLimitMeansNoLimit() {
    DailyBudget budget = budget(-5);
    budget.add(1_000);
    assertThat(budget.exhausted()).isFalse();
    assertThat(budget.limitBytes()).isZero();
  }

  @Test
  void itIsUsedUpWhenTheCountReachesTheLimitNotBefore() {
    DailyBudget budget = budget(1_000);
    budget.add(999);
    assertThat(budget.exhausted()).isFalse();
    budget.add(1);
    assertThat(budget.exhausted()).isTrue();
    assertThat(budget.usedToday()).isEqualTo(1_000);
  }

  @Test
  void whatWasAlreadyBeingSentStillCountsPastTheLimit() {
    // The limit is asked before sending, counted after: the count may end above the limit.
    DailyBudget budget = budget(1_000);
    budget.add(900);
    budget.add(900);
    assertThat(budget.exhausted()).isTrue();
    assertThat(budget.usedToday()).isEqualTo(1_800);
  }

  @Test
  void aNewDayStartsFromZero() {
    DailyBudget budget = budget(1_000);
    budget.add(5_000);
    assertThat(budget.exhausted()).isTrue();

    today.set(LocalDate.of(2026, 12, 10));

    assertThat(budget.exhausted()).isFalse();
    assertThat(budget.usedToday()).isZero();
    budget.add(400);
    assertThat(budget.usedToday()).isEqualTo(400);
  }

  @Test
  void bytesAddedAfterMidnightBelongToTheNewDay() {
    DailyBudget budget = budget(1_000);
    budget.add(999);
    today.set(LocalDate.of(2026, 12, 10));
    budget.add(2);
    assertThat(budget.usedToday()).isEqualTo(2);
    assertThat(budget.exhausted()).isFalse();
  }
}
