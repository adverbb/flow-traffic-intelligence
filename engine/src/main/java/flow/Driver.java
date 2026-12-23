package flow;

public enum Driver {
  CONSERVATIVE(1.0, 2.0, 1.8, 2.5, 0.90, 1.2),
  HUMAN(1.5, 2.0, 1.3, 2.0, 1.0, 0.8),
  AGGRESSIVE(2.0, 3.0, 0.9, 1.5, 1.0, 0.5),
  AUTONOMOUS(1.7, 2.5, 0.9, 1.8, 1.0, 0.2),
  COOPERATIVE(1.7, 2.5, 0.65, 1.6, 1.0, 0.1);
  public final double acceleration, braking, headway, gap, speedFactor, reaction;

  Driver(double a, double b, double t, double s, double f, double r) {
    acceleration = a;
    braking = b;
    headway = t;
    gap = s;
    speedFactor = f;
    reaction = r;
  }

  public double idm(double speed, double limit, double separation, double leaderSpeed) {
    return idm(speed, limit, separation, leaderSpeed, headway);
  }

  public double idm(
      double speed, double limit, double separation, double leaderSpeed, double timeGap) {
    double desired =
        gap
            + Math.max(
                0,
                speed * timeGap
                    + speed * (speed - leaderSpeed) / (2 * Math.sqrt(acceleration * braking)));
    return Math.max(
        -8,
        Math.min(
            acceleration,
            acceleration
                * (1
                    - Math.pow(speed / (limit * speedFactor), 4)
                    - Math.pow(desired / Math.max(0.05, separation), 2))));
  }
}
