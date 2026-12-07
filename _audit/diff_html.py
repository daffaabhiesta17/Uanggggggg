import difflib

m = open("mockup-investasi.html", encoding="utf-8").read().splitlines()
i = open("index.html", encoding="utf-8").read().splitlines()

m_cut = next(idx for idx, l in enumerate(m) if l.strip() == "<script>")
i_cut = next(idx for idx, l in enumerate(i) if "supabase-js@" in l)

print(f"mockup pre-script lines: {m_cut}, index pre-script lines: {i_cut}")
for line in difflib.unified_diff(m[:m_cut], i[:i_cut], fromfile="mockup-investasi.html", tofile="index.html", lineterm="", n=1):
    print(line)

print("=== SCRIPT TAIL (index.html) ===")
for idx in range(i_cut, len(i)):
    print(f"{idx+1}: {i[idx]}")
