TITLE = "SMA 20"

def calc(df):
    return df.close.rolling(20).mean()
