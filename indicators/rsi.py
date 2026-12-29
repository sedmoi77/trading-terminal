TITLE = "RSI 14"
PANEL = True  # рисовать в отдельном окне под графиком

def calc(df):
    change = df.close.diff()
    up = change.clip(lower=0).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    down = (-change.clip(upper=0)).ewm(alpha=1 / 14, adjust=False, min_periods=14).mean()
    return 100 * up / (up + down)
