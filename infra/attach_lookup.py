"""Route the weather lookup on a CloudFront distribution to the dicra-weather-lookup function. Safe to rerun.

    python3 infra/attach_lookup.py EEXAMPLEPREPROD '/api/*'            pre-prod (page at /)
    python3 infra/attach_lookup.py EEXAMPLEPROD '/weather/api/*'     production (page at /weather/)

The function URL, origin access control, cache policy and guard come from the dicra-weather-sync stack outputs.
The new behavior is a copy of the one that serves the page, so it keeps that page's response headers policy,
and it goes first so it wins over /weather/* and the default.
"""
import copy
import sys

import boto3

ORIGIN_ID = "weather-lookup"
dist, pattern = sys.argv[1], sys.argv[2]
out = {o["OutputKey"]: o["OutputValue"] for o in boto3.client("cloudformation", region_name="ap-south-1")
       .describe_stacks(StackName="dicra-weather-sync")["Stacks"][0]["Outputs"]}
cf = boto3.client("cloudfront")
got = cf.get_distribution_config(Id=dist)
cfg = got["DistributionConfig"]

origins = [o for o in cfg["Origins"]["Items"] if o["Id"] != ORIGIN_ID]
origins.append({
    "Id": ORIGIN_ID, "DomainName": out["LookupUrl"].removeprefix("https://").rstrip("/"), "OriginPath": "",
    "CustomHeaders": {"Quantity": 0}, "ConnectionAttempts": 3, "ConnectionTimeout": 10,
    "OriginShield": {"Enabled": False}, "OriginAccessControlId": out["LookupAccessControlId"],
    "CustomOriginConfig": {"HTTPPort": 80, "HTTPSPort": 443, "OriginProtocolPolicy": "https-only",
                           "OriginSslProtocols": {"Quantity": 1, "Items": ["TLSv1.2"]},
                           "OriginReadTimeout": 30, "OriginKeepaliveTimeout": 5},
})
cfg["Origins"] = {"Quantity": len(origins), "Items": origins}

behaviors = [b for b in cfg["CacheBehaviors"].get("Items", []) if b["PathPattern"] != pattern]
page_pattern = pattern.replace("api/*", "*")  # /weather/api/* sits under /weather/*, /api/* under the default
page = next((b for b in behaviors if b["PathPattern"] == page_pattern), cfg["DefaultCacheBehavior"])
lookup = copy.deepcopy(page)
lookup.pop("OriginRequestPolicyId", None)  # no viewer headers to the function: CloudFront signs for its own host
lookup.update({
    "PathPattern": pattern, "TargetOriginId": ORIGIN_ID, "ViewerProtocolPolicy": "https-only", "Compress": True,
    "AllowedMethods": {"Quantity": 2, "Items": ["GET", "HEAD"],
                       "CachedMethods": {"Quantity": 2, "Items": ["GET", "HEAD"]}},
    "CachePolicyId": out["LookupCachePolicyId"],
    "LambdaFunctionAssociations": {"Quantity": 0},
    "FunctionAssociations": {"Quantity": 1, "Items": [{"FunctionARN": out["LookupGuardArn"], "EventType": "viewer-request"}]},
})
cfg["CacheBehaviors"] = {"Quantity": len(behaviors) + 1, "Items": [lookup] + behaviors}

cf.update_distribution(Id=dist, IfMatch=got["ETag"], DistributionConfig=cfg)
print(f"{dist}: {pattern} -> {ORIGIN_ID} ({out['LookupUrl']}), copied from {page.get('PathPattern', 'default')} behavior;"
      f" behaviors now {[b['PathPattern'] for b in cfg['CacheBehaviors']['Items']]}")
