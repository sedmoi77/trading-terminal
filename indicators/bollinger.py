TITLE = "Bollinger"

def calc(df):
    mid = df.close.rolling(20).mean()
    dev = df.close.rolling(20).std()
    return {"верх": mid + 2 * dev, "середина": mid, "низ": mid - 2 * dev}
