"""OPTIONAL — only needed if you retrain the model in Python and want to refresh web/data/model.json.
The website itself does NOT need Python. Requires: scikit-learn, joblib, pandas.

    python tools/optional/export_model.py models/best_model.joblib web/data/model.json

Exports the sklearn pipeline (OneHotEncoder + StandardScaler + DecisionTreeClassifier) as plain JSON arrays
that web/js/engine.js executes with bit-for-bit identical results (verified by tools/test/engine.test.mjs).
"""
import json, sys, joblib, pandas as pd

src, dst = sys.argv[1], sys.argv[2]
m = joblib.load(src); pre, clf = m.named_steps["preprocess"], m.named_steps["clf"]
ohe, sc = pre.named_transformers_["cat"], pre.named_transformers_["num"]
cat_cols = ["protocol_type", "service", "flag"]; num_cols = list(pre.transformers_[1][2])
feat = [{"t": "c", "col": c, "val": str(v)} for i, c in enumerate(cat_cols) for v in ohe.categories_[i]]
feat += [{"t": "n", "col": c, "mean": float(sc.mean_[j]), "scale": float(sc.scale_[j])} for j, c in enumerate(num_cols)]
tr = clf.tree_; left = tr.children_left.tolist()
thr = [0 if left[i] == -1 else (0.5 if feat[tr.feature[i]]["t"] == "c" else float(tr.threshold[i])) for i in range(tr.node_count)]
probs = tr.value[:, 0, :] / tr.value[:, 0, :].sum(axis=1, keepdims=True)
names = [n.split("__", 1)[-1] for n in pre.get_feature_names_out()]
imp = pd.Series(clf.feature_importances_, index=names).groupby(level=0).sum().sort_values(ascending=False)
json.dump({"classes": [str(c) for c in clf.classes_], "features": feat, "left": left, "right": tr.children_right.tolist(),
           "feature": tr.feature.tolist(), "threshold": thr,
           "leaf": {str(i): [round(float(x), 6) for x in probs[i]] for i in range(tr.node_count) if left[i] == -1},
           "categories": {c: [str(x) for x in ohe.categories_[i]] for i, c in enumerate(cat_cols)}, "numeric": num_cols,
           "columns": [str(c) for c in getattr(pre, "feature_names_in_", cat_cols + num_cols)], "importances": {k: float(v) for k, v in imp.head(40).items()}},
          open(dst, "w"), separators=(",", ":"))
print("exported", tr.node_count, "nodes →", dst)
