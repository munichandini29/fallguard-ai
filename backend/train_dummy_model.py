import joblib
import numpy as np
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC


def extract_features(window_acc, window_gyro):
  """
    window_acc: shape (100, 3) -> [AccX, AccY, AccZ] in g
    window_gyro: shape (100, 3) -> [GyroX, GyroY, GyroZ] in deg/s
    """
  # 1. Signal Magnitude Vector (SMV)
  smv = np.sqrt(np.sum(window_acc**2, axis=1))
  smv_max = np.max(smv)
  smv_min = np.min(smv)
  smv_std = np.std(smv)

  # 2. Jerk (rate of change of acceleration at 50Hz -> dt = 0.02s)
  jerk = np.linalg.norm(np.diff(window_acc, axis=0) / 0.02, axis=1)
  jerk_max = np.max(jerk)
  jerk_mean = np.mean(jerk)

  # 3. Orientation / Tilt Angle Change (from vertical Z-axis)
  # Compare first 15 samples (pre-event) vs last 15 samples (post-event)
  start_vec = np.mean(window_acc[:15], axis=0)
  end_vec = np.mean(window_acc[-15:], axis=0)
  cos_angle = np.dot(start_vec, end_vec) / (
      np.linalg.norm(start_vec) * np.linalg.norm(end_vec) + 1e-6
  )
  tilt_change_deg = np.degrees(np.arccos(np.clip(cos_angle, -1.0, 1.0)))

  # 4. Gyroscope peak angular velocity
  gyro_mag = np.sqrt(np.sum(window_gyro**2, axis=1))
  gyro_max = np.max(gyro_mag)

  # 5. Post-impact inactivity (std of last 25 samples)
  post_impact_std = np.std(smv[-25:])

  return np.array([
      smv_max,
      smv_min,
      smv_std,
      jerk_max,
      jerk_mean,
      tilt_change_deg,
      gyro_max,
      post_impact_std,
  ])


def generate_dataset(n_samples=1200):
  X, y = [], []
  rng = np.random.default_rng(42)

  for i in range(n_samples):
    label = i % 2  # 0 = ADL (Normal/Sit/Walk), 1 = Fall
    acc = np.zeros((100, 3))
    gyro = np.zeros((100, 3))

    if label == 0:
      # Normal activities: standing, walking, or sitting down quickly
      activity_type = rng.choice(["walk", "sit", "turn"])
      if activity_type == "walk":
        t = np.linspace(0, 2, 100)
        acc[:, 0] = 0.15 * np.sin(2 * np.pi * 2 * t) + rng.normal(0, 0.05, 100)
        acc[:, 1] = 0.15 * np.cos(2 * np.pi * 2 * t) + rng.normal(0, 0.05, 100)
        acc[:, 2] = 1.0 + 0.25 * np.sin(2 * np.pi * 4 * t) + rng.normal(
            0, 0.06, 100
        )
        gyro = rng.normal(0, 25, (100, 3))
      elif activity_type == "sit":
        # Quick sit: moderate vertical spike (~1.8g), posture remains upright (small tilt change)
        acc[:, 2] = 1.0 + rng.normal(0, 0.04, 100)
        acc[40:55, 2] += rng.uniform(0.5, 0.9)
        acc[:, 0] = rng.normal(0.05, 0.05, 100)
        acc[:, 1] = rng.normal(0.05, 0.05, 100)
        gyro[35:60] = rng.normal(0, 60, (25, 3))
      else:
        acc[:, 2] = 1.0 + rng.normal(0, 0.04, 100)
        acc[:, 0] = rng.normal(0, 0.08, 100)
        gyro[30:70, 2] = rng.uniform(80, 140)
    else:
      # Fall event: free-fall dip (<0.6g) -> high impact spike (>2.8g) -> horizontal orientation (~75-90 deg tilt) -> stillness
      acc[:35, 2] = 1.0 + rng.normal(0, 0.05, 35)
      acc[35:45, 2] = rng.uniform(0.2, 0.5, 10)  # Free fall
      # Impact spike across axes
      impact_axis = rng.choice([0, 1])
      acc[45:53, impact_axis] = rng.uniform(2.6, 4.2, 8)
      acc[45:53, 2] = rng.uniform(1.8, 3.2, 8)
      # Lying horizontal after fall (gravity shifts from Z to X or Y)
      acc[53:, impact_axis] = rng.choice([-1.0, 1.0]) + rng.normal(0, 0.03, 47)
      acc[53:, 2] = rng.normal(0.05, 0.03, 47)
      gyro[35:55] = rng.uniform(-280, 280, (20, 3))
      gyro[55:] = rng.normal(0, 3, (45, 3))

    X.append(extract_features(acc, gyro))
    y.append(label)

  return np.array(X), np.array(y)


if __name__ == "__main__":
  X, y = generate_dataset()
  X_train, X_test, y_train, y_test = train_test_split(
      X, y, test_size=0.2, random_state=42
  )
  model = make_pipeline(
      StandardScaler(), SVC(kernel="rbf", C=2.0, probability=True)
  )
  model.fit(X_train, y_train)
  preds = model.predict(X_test)
  print(classification_report(y_test, preds, target_names=["Non-Fall", "Fall"]))
  joblib.dump(model, "fall_svm_model.pkl")
  print("Saved fall_svm_model.pkl successfully!")