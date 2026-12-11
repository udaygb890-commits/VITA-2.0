# Data sources

The filenames below refer to the CSVs supplied for the project. The two classification sources are linked in their respective sections. Exact listing URLs and versions for the other CSVs were unavailable from the attachments.

| Source file | Observations and use |
| --- | --- |
| dailyActivity_merged.csv | Participant-date Fitbit activity totals. Powers the historical steps explorer and activity correlation. |
| heartrate_seconds_merged.csv | Timestamped Fitbit heart rate values. Inventory. |
| hourlyCalories_merged.csv | Hourly Fitbit calorie values. Inventory. |
| hourlyIntensities_merged.csv | Hourly Fitbit total and average intensity. Inventory. |
| hourlySteps_merged.csv | Hourly Fitbit step totals. Powers the hour-of-day step summary. |
| minuteCaloriesNarrow_merged.csv | Minute-level Fitbit calorie estimates. Inventory. |
| minuteIntensitiesNarrow_merged.csv | Minute-level Fitbit intensity values. Inventory. |
| minuteMETsNarrow_merged.csv | Minute-level Fitbit MET values. Inventory. |
| minuteSleep_merged.csv | Fitbit sleep timestamps, coded values, and log identifiers. Inventory. |
| minuteStepsNarrow_merged.csv | Minute-level Fitbit step counts. Inventory. |
| weightLogInfo_merged.csv | Fitbit weight entries with BMI, optional fat data, and logging metadata. Inventory. |
| Indian_Food_Nutrition_Processed.csv | Dish names and nutrient values. Powers the searchable reference and nutrient summaries. Serving basis was unavailable in the CSV. |
| AQI and Lat Long of Countries.csv | City-level AQI values, pollutant categories, and coordinates. Powers the observed category distribution. |
| disease_medicine.csv | Medicine names, disease identifiers, composition, and descriptions. Inventory only. |

The Fitbit daily extract includes 457 records across 35 participant identifiers and 32 observed dates from March 12 through April 12, 2016. Its overall record-weighted average is 6,547 steps per day. Daily sample sizes vary and are shown for each date. Participant identifiers are excluded from browser responses. Dataset families are kept independent, and historical observations are kept separate from the demo journal.

The [CSV inventory](dataset-inventory.json) records the parsed row totals, headers, missing values, and unexpected field counts for all 14 files. The AQI file has 302 records with unexpected field counts.

Daily steps and combined light, fair, and very active minutes have a Pearson correlation of 0.776 across 457 participant-days. Both are tracker-derived, and each person can contribute multiple observations. The hour selector summarizes 24,084 hourly rows by their recorded clock hour. The nutrition selector presents medians and interquartile ranges for 1,014 dish entries as reported in the CSV. The AQI explorer drops 302 malformed records and collapses 2,437 repetitions of the same country, city, AQI value, and category, leaving 13,956 distinct observations across 174 listed countries. The AQI file provides no observation dates.

## Stroke classification dataset

The separately supplied `healthcare-dataset-stroke-data.csv` has 5,110 records, including 249 with the `stroke=1` label (4.87%) and 201 with missing BMI. The features describe demographics, health history, glucose, BMI, and smoking status. The outcome records a stroke label. Timing and symptom fields are absent. [Kaggle Stroke Prediction Dataset](https://www.kaggle.com/datasets/fedesoriano/stroke-prediction-dataset)

A categorical naïve Bayes model with equal class priors used six features. The fixed-seed stratified holdout contained 1,022 records, including 50 stroke-positive records. Participant IDs were used for uniqueness validation. The evaluation uses one split and has no external validation.

| Model | Accuracy | Precision | Recall | F1 | TN / FP / FN / TP |
| --- | ---: | ---: | ---: | ---: | --- |
| Naïve Bayes | 73.29% | 12.71% | 76.00% | 21.78% | 711 / 261 / 12 / 38 |
| Majority baseline | 95.11% | 0% | 0% | 0% | 972 / 0 / 50 / 0 |

The evaluation is an offline educational experiment. Journal entries are excluded from model input.

## Diabetes Health Indicators dataset

The `diabetes_012_health_indicators_BRFSS2015.csv` archive member has 253,680 rows, 21 features, and the `Diabetes_012` target. Its classes are 0 for no diabetes or diabetes during pregnancy only (213,703), 1 for prediabetes (4,631), and 2 for diabetes (35,346). Modeled features were complete in this extract. The source represents an unweighted analysis of a processed 2015 survey sample. The modeling CSV omits survey weights, and respondent reports and cross-sectional measurements limit generalizability. [Kaggle Diabetes Health Indicators Dataset](https://www.kaggle.com/datasets/alexteboul/diabetes-health-indicators-dataset) · [CDC 2015 BRFSS documentation](https://www.cdc.gov/brfss/annual_data/annual_2015.html) · [Derived dataset codebook](https://gedeck.github.io/DS-6030/datasets/diabetes.html)

## Independent model comparison

Each study uses the first held-out fold from a seeded five-fold stratified group split. Grouping by identical full feature profiles keeps those profiles together. The split leaves 50,735 diabetes records and 1,022 stroke records for testing. Feature scaling, median numeric imputation, categorical mode imputation, and one-hot category encoding are fitted on training records. The stroke participant identifier is excluded from model input. Logistic regression uses balanced class weights. The random forest uses per-bootstrap balanced class weights, 100 trees, a maximum depth of 14, and at least eight records per leaf. The majority-class model provides context for accuracy.

| Dataset | Model | Accuracy | Precision | Recall | F1 | ROC-AUC |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Diabetes | Logistic regression | 64.45% | 44.71% | 52.51% | 42.78% | 77.34% |
| Diabetes | Random forest | 71.65% | 42.97% | 50.21% | 43.37% | 76.51% |
| Diabetes | Majority baseline | 84.24% | 28.08% | 33.33% | 30.48% | 50.00% |
| Stroke | Logistic regression | 72.80% | 13.46% | 84.00% | 23.20% | 84.54% |
| Stroke | Random forest | 87.77% | 19.01% | 46.00% | 26.90% | 84.73% |
| Stroke | Majority baseline | 95.11% | 0.00% | 0.00% | 0.00% | 50.00% |

Stroke precision, recall, and F1 refer to the positive class. Diabetes metrics are macro-averaged with one-vs-rest ROC-AUC. The forest classified 38 of 926 prediabetes holdout records correctly. The logistic model classified 302 correctly. Stroke logistic regression classified 42 of 50 stroke-positive records correctly and flagged 270 stroke-negative records. The forest classified 23 correctly and flagged 98 stroke-negative records. These differences illustrate the effects of class imbalance and decision thresholds.

The [aggregate results](model-results.json) include both confusion matrices, per-class metrics, and feature importance for each trained model. Importance is the mean decrease in held-out ROC-AUC across three shuffles of one original feature at a time. It uses a fixed stratified 6,000-record diabetes test subset and all 1,022 stroke holdout records. Related inputs can share information, and importance estimates describe model behavior. The studies use one split each and need external validation for any clinical application.

### Reproduce the evaluation

The offline training script was verified with scikit-learn 1.10.0, pandas 3.1.2, and NumPy 2.5.5. Install these packages in a Python environment, then run the following command with local source paths. The Node.js server reads the resulting aggregate JSON and does not require Python at runtime.

```powershell
python train-models.py --diabetes "path/to/diabetes.csv.zip" --stroke "path/to/healthcare-dataset-stroke-data.csv"
```

Source checksums for the CSV bytes used for this run:

| CSV | SHA-256 |
| --- | --- |
| Diabetes archive member | `a971809d0786d2d7d7f6070f83dfe8af9d860ea33a79e0e2701c8a49f78f9861` |
| Stroke | `644d473b05d2797006bd94865e4f8bb057f0c721617911613c82c8fcfc707420` |

### Phase 3 leakage audit

Rebuilt both splits from the verified source CSVs using the stored seed and compared class counts with the saved results. Neither study had an overlapping row index or identical predictor group across train and holdout. The diabetes file contained 25,772 rows whose predictor profiles repeated an earlier row. Those profiles were kept within one split. The stroke file had zero repeated predictor profiles.

| Study | Train | Holdout | Overlapping rows | Overlapping predictor groups |
| --- | ---: | ---: | ---: | ---: |
| Diabetes | 202,945 | 50,735 | 0 | 0 |
| Stroke | 4,088 | 1,022 | 0 | 0 |

The training pipeline drops the outcome and participant ID before fitting, and fits imputation, scaling, and encoding on training rows. Imbalance weights come from training labels. Holdout predictions and permutation importance are computed after fitting. The split does not establish a temporal or external validation cohort. In both files, cross-sectional indicators can describe people after diagnosis. The analysis measures the recorded labels within each dataset and has no connection to personal journal records.
