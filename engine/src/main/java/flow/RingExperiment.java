package flow;

import java.util.*;

public final class RingExperiment {
  public record Config(
      long seed,
      int vehicles,
      double length,
      double autonomy,
      double reaction,
      double braking,
      double speedVariation,
      double latency,
      double duration,
      boolean coordination) {
    public Config {
      if (vehicles < 2
          || vehicles > 150
          || !Double.isFinite(length)
          || length < vehicles * 6
          || length > 5000
          || !Double.isFinite(autonomy)
          || autonomy < 0
          || autonomy > 1
          || !Double.isFinite(reaction)
          || reaction < 0
          || reaction > 2
          || !Double.isFinite(braking)
          || braking < 1
          || braking > 8
          || !Double.isFinite(speedVariation)
          || speedVariation < 0
          || speedVariation > 5
          || !Double.isFinite(latency)
          || latency < 0
          || latency > 3
          || !Double.isFinite(duration)
          || duration < 10
          || duration > 300) throw new IllegalArgumentException("Invalid ring configuration");
    }
  }

  public record Point(
      double time, int vehicle, double position, double speed, boolean autonomous) {}

  public record Result(
      Config config,
      List<Point> trajectories,
      double meanSpeed,
      double speedDeviation,
      double throughput,
      long hardBrakes,
      double distance,
      double lapTimeEstimate) {}

  public static Result run(Config c) {
    int n = c.vehicles();
    double dt = Simulation.DT, spacing = c.length() / n;
    double[] pos = new double[n],
        speed = new double[n],
        accel = new double[n],
        gap = new double[n],
        leadSpeed = new double[n],
        last = new double[n],
        desired = new double[n];
    boolean[] autonomous = new boolean[n];
    var rng = new Random(c.seed());
    var points = new ArrayList<Point>();
    for (int i = 0; i < n; i++) {
      pos[i] = i * spacing;
      speed[i] = Math.min(10, Math.max(0, spacing - 6));
      autonomous[i] = rng.nextDouble() < c.autonomy();
      desired[i] = 15 + c.speedVariation() * (rng.nextDouble() - 0.5);
      last[i] = -10;
    }
    double sum = 0, sumSq = 0, distance = 0;
    long observations = 0, brakes = 0, crossings = 0;
    for (int t = 0; t < c.duration() / dt; t++) {
      double time = t * dt;
      if (t % 4 == 0)
        for (int i = 0; i < n; i++) points.add(new Point(time, i, pos[i], speed[i], autonomous[i]));
      double[] move = new double[n], nextSpeed = new double[n], nextAccel = new double[n];
      for (int i = 0; i < n; i++) {
        int ahead = (i + 1) % n;
        double separation = (pos[ahead] - pos[i] + c.length()) % c.length() - Simulation.LENGTH;
        double reaction = autonomous[i] ? 0.2 : c.reaction();
        if (time - last[i] >= reaction) {
          gap[i] = separation;
          leadSpeed[i] = speed[ahead];
          last[i] = time;
        }
        Driver d = autonomous[i] ? Driver.AUTONOMOUS : Driver.HUMAN;
        boolean cooperative =
            c.coordination() && autonomous[i] && autonomous[ahead] && c.latency() <= 0.5;
        double a =
            d.idm(speed[i], desired[i], gap[i], leadSpeed[i], cooperative ? 0.65 : d.headway);
        if (cooperative) a = Math.max(-8, Math.min(d.acceleration, a + 0.35 * accel[ahead]));
        if (i == 0 && time >= 10 && time < 12) a = -c.braking();
        double candidate = Math.max(0, Math.min(desired[i], speed[i] + a * dt));
        // All vehicles use pre-step leader positions, a conservative no-overlap bound.
        move[i] =
            Math.max(0, Math.min((candidate + speed[i]) * dt / 2, separation - Simulation.SAFETY));
        nextSpeed[i] = Math.min(candidate, Math.max(0, 2 * move[i] / dt - speed[i]));
        nextAccel[i] = (nextSpeed[i] - speed[i]) / dt;
        if (nextAccel[i] < -3 && speed[i] >= 1) brakes++;
      }
      for (int i = 0; i < n; i++) {
        if (pos[i] + move[i] >= c.length()) crossings++;
        pos[i] = (pos[i] + move[i]) % c.length();
        speed[i] = nextSpeed[i];
        accel[i] = nextAccel[i];
        sum += speed[i];
        sumSq += speed[i] * speed[i];
        distance += move[i];
        observations++;
      }
      for (int i = 0; i < n; i++) {
        int ahead = (i + 1) % n;
        if ((pos[ahead] - pos[i] + c.length()) % c.length()
            < Simulation.LENGTH + Simulation.SAFETY - 1e-7)
          throw new IllegalStateException("Ring overlap");
      }
    }
    double mean = sum / observations;
    return new Result(
        c,
        List.copyOf(points),
        mean,
        Math.sqrt(Math.max(0, sumSq / observations - mean * mean)),
        crossings * 3600 / c.duration(),
        brakes,
        distance,
        mean > 0 ? c.length() / mean : 0);
  }
}
