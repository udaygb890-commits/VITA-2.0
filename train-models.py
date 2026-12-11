"""Evaluate public CSVs offline; the VITA web server consumes the aggregate JSON."""

import argparse
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedGroupKFold, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

SEED = 42
DIABETES_CSV = "diabetes_012_health_indicators_BRFSS2015.csv"


def read_frame(path, filename):
    if path.suffix.lower() == ".zip":
        with ZipFile(path) as archive:
            members = [name for name in archive.namelist() if Path(name).name == filename]
            if len(members) != 1:
                raise ValueError(f"Expected one {filename} in {path.name}")
            with archive.open(members[0]) as member:
                return pd.read_csv(member)
    return pd.read_csv(path)


def prepare_frame(frame, target, class_labels, categorical):
    if "id" in frame:
        if frame["id"].isna().any() or frame["id"].duplicated().any():
            raise ValueError("Expected unique participant identifiers")
        frame = frame.drop(columns=["id"])
    observed = pd.to_numeric(frame.pop(target), errors="raise")
    if observed.isna().any() or set(observed.unique()) != set(range(len(class_labels))):
        raise ValueError(f"Unexpected {target} values")
    for name in frame:
        if name in categorical:
            values = frame[name].astype("object").map(
                lambda value: value.strip() if isinstance(value, str) else value
            )
            frame[name] = values.replace("", np.nan)
        else:
            frame[name] = pd.to_numeric(frame[name], errors="raise").replace(
                [np.inf, -np.inf], np.nan
            )
    return frame, observed.astype(int)


def preprocessor(numeric, categorical):
    return ColumnTransformer([
        ("numeric", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), numeric),
        ("categorical", make_pipeline(
            SimpleImputer(strategy="most_frequent"),
            OneHotEncoder(handle_unknown="ignore"),
        ), categorical),
    ])


def evaluate(fitted, x_holdout, y_holdout, labels):
    predicted = fitted.predict(x_holdout)
    probabilities = fitted.predict_proba(x_holdout)
    binary = len(labels) == 2
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_holdout, predicted, average="binary" if binary else "macro", zero_division=0
    )
    class_precision, class_recall, class_f1, support = precision_recall_fscore_support(
        y_holdout, predicted, labels=labels, zero_division=0
    )
    auc = (
        roc_auc_score(y_holdout, probabilities[:, 1])
        if binary else roc_auc_score(y_holdout, probabilities, multi_class="ovr", average="macro")
    )
    return {
        "accuracy": float(accuracy_score(y_holdout, predicted)),
        "precision": float(precision),
        "recall": float(recall),
        "f1": float(f1),
        "rocAuc": float(auc),
        "confusionMatrix": confusion_matrix(y_holdout, predicted, labels=labels).tolist(),
        "perClass": [
            {"precision": float(p), "recall": float(r), "f1": float(f), "support": int(n)}
            for p, r, f, n in zip(class_precision, class_recall, class_f1, support, strict=True)
        ],
    }


def counts(values, labels):
    return [int((values == label).sum()) for label in labels]


def study(frame, title, filename, target, class_labels, categorical=()):
    categorical = list(categorical)
    predictors, outcome = prepare_frame(frame, target, class_labels, categorical)
    labels = list(range(len(class_labels)))
    groups = pd.util.hash_pandas_object(predictors, index=False).to_numpy()
    split = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    train, holdout = next(split.split(predictors, outcome, groups))
    if np.intersect1d(groups[train], groups[holdout]).size:
        raise AssertionError("Identical predictor profiles crossed the split")
    if set(outcome.iloc[train]) != set(labels) or set(outcome.iloc[holdout]) != set(labels):
        raise ValueError("Every outcome class must occur in both splits")
    x_train, y_train = predictors.iloc[train], outcome.iloc[train]
    x_holdout, y_holdout = predictors.iloc[holdout], outcome.iloc[holdout]
    x_importance, y_importance = x_holdout, y_holdout
    if len(x_holdout) > 6000:
        x_importance, _, y_importance, _ = train_test_split(
            x_holdout, y_holdout, train_size=6000, stratify=y_holdout, random_state=SEED
        )
    numeric = [name for name in predictors if name not in categorical]
    models = [
        ("Logistic regression", LogisticRegression(
            class_weight="balanced", max_iter=600, random_state=SEED,
        )),
        ("Random forest", RandomForestClassifier(
            n_estimators=100, max_depth=14, min_samples_leaf=8,
            class_weight="balanced_subsample", random_state=SEED, n_jobs=3,
        )),
        ("Majority baseline", DummyClassifier(strategy="most_frequent")),
    ]
    result = {
        "title": title,
        "file": filename,
        "target": target,
        "labels": class_labels,
        "rows": len(frame),
        "classCounts": counts(outcome, labels),
        "trainCounts": counts(y_train, labels),
        "holdoutCounts": counts(y_holdout, labels),
        "identicalPredictorRows": int(predictors.duplicated().sum()),
        "features": list(predictors.columns),
        "missing": {name: int(predictors[name].isna().sum()) for name in predictors},
        "metricAveraging": "Binary metrics for the stroke class" if len(labels) == 2 else
            "Macro precision, recall, F1 and one-vs-rest ROC-AUC",
        "importanceRows": len(x_importance),
        "models": [],
    }
    for name, model in models:
        pipeline = make_pipeline(preprocessor(numeric, categorical), model)
        pipeline.fit(x_train, y_train)
        scores = evaluate(pipeline, x_holdout, y_holdout, labels)
        importance = []
        if name != "Majority baseline":
            ranking = permutation_importance(
                pipeline, x_importance, y_importance,
                scoring="roc_auc" if len(labels) == 2 else "roc_auc_ovr",
                n_repeats=3, random_state=SEED,
            )
            importance = sorted(
                (
                    {"feature": feature, "mean": float(mean), "sd": float(sd)}
                    for feature, mean, sd in zip(
                        predictors, ranking.importances_mean, ranking.importances_std, strict=True
                    )
                ),
                key=lambda item: item["mean"],
                reverse=True,
            )
        result["models"].append({"name": name, **scores, "importance": importance})
        print(f"{title} | {name} | ROC-AUC {scores['rocAuc']:.4f}", flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--diabetes", type=Path, required=True)
    parser.add_argument("--stroke", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("model-results.json"))
    args = parser.parse_args()
    studies = [
        study(
            read_frame(args.diabetes, DIABETES_CSV),
            "Diabetes health indicators", DIABETES_CSV, "Diabetes_012",
            ["No diabetes or pregnancy only", "Prediabetes", "Diabetes"],
        ),
        study(
            read_frame(args.stroke, "healthcare-dataset-stroke-data.csv"),
            "Stroke label classification", "healthcare-dataset-stroke-data.csv", "stroke",
            ["No recorded stroke", "Recorded stroke"],
            ("gender", "ever_married", "work_type", "Residence_type", "smoking_status"),
        ),
    ]
    output = {"seed": SEED, "sklearn": sklearn.__version__, "studies": studies}
    temporary = args.output.with_suffix(".tmp")
    temporary.write_text(json.dumps(output, indent=2, allow_nan=False) + "\n", encoding="utf8")
    temporary.replace(args.output)


if __name__ == "__main__":
    main()
