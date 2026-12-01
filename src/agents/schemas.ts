import { Type, type Schema } from '@google/genai';
import { z } from 'zod';

export const visionOutputZodSchema = z.object({
  detected_summary: z.object({
    person: z.number().int().min(0),
    vehicle: z.number().int().min(0),
    building: z.number().int().min(0),
    boat: z.number().int().min(0),
    other: z.number().int().min(0),
    total: z.number().int().min(0),
  }),
  visual_hazards: z.array(
    z.object({
      tag: z.string().min(1),
      severity: z.enum(['Low', 'Moderate', 'Severe', 'Critical']),
      confidence: z.number().min(0).max(1),
      evidence: z.string().min(1),
    })
  ),
  change_detection_notes: z.string().min(1),
  data_confidence_score: z.number().min(0).max(100),
});

export const visionGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    detected_summary: {
      type: Type.OBJECT,
      properties: {
        person: { type: Type.INTEGER },
        vehicle: { type: Type.INTEGER },
        building: { type: Type.INTEGER },
        boat: { type: Type.INTEGER },
        other: { type: Type.INTEGER },
        total: { type: Type.INTEGER },
      },
      required: ['person', 'vehicle', 'building', 'boat', 'other', 'total'],
    },
    visual_hazards: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          tag: { type: Type.STRING },
          severity: {
            type: Type.STRING,
            enum: ['Low', 'Moderate', 'Severe', 'Critical'],
          },
          confidence: { type: Type.NUMBER },
          evidence: { type: Type.STRING },
        },
        required: ['tag', 'severity', 'confidence', 'evidence'],
      },
    },
    change_detection_notes: { type: Type.STRING },
    data_confidence_score: { type: Type.NUMBER },
  },
  required: [
    'detected_summary',
    'visual_hazards',
    'change_detection_notes',
    'data_confidence_score',
  ],
};

export const damageOutputZodSchema = z.object({
  overall_severity: z.enum(['Low', 'Moderate', 'Severe', 'Critical']),
  flood_or_hazard_index: z.number().min(0).max(100),
  infrastructure_impacts: z.array(
    z.object({
      asset_type: z.string().min(1),
      status: z.enum([
        'Operational',
        'Degraded',
        'Inundated',
        'Damaged',
        'Blocked',
      ]),
      reasoning: z.string().min(1),
    })
  ),
  telemetry_evidence: z.array(
    z.object({
      metric: z.string().min(1),
      value: z.string().min(1),
      source: z.string().min(1),
    })
  ),
});

export const damageGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    overall_severity: {
      type: Type.STRING,
      enum: ['Low', 'Moderate', 'Severe', 'Critical'],
    },
    flood_or_hazard_index: { type: Type.NUMBER },
    infrastructure_impacts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          asset_type: { type: Type.STRING },
          status: {
            type: Type.STRING,
            enum: ['Operational', 'Degraded', 'Inundated', 'Damaged', 'Blocked'],
          },
          reasoning: { type: Type.STRING },
        },
        required: ['asset_type', 'status', 'reasoning'],
      },
    },
    telemetry_evidence: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          metric: { type: Type.STRING },
          value: { type: Type.STRING },
          source: { type: Type.STRING },
        },
        required: ['metric', 'value', 'source'],
      },
    },
  },
  required: [
    'overall_severity',
    'flood_or_hazard_index',
    'infrastructure_impacts',
    'telemetry_evidence',
  ],
};

export const spatialOutputZodSchema = z.object({
  accessible_facilities: z.array(
    z.object({
      name: z.string().min(1),
      type: z.string().min(1),
      distance_km: z.number().nonnegative(),
      eta_min: z.number().nonnegative(),
      status: z.enum(['Accessible', 'Caution', 'Impaired']),
    })
  ),
  blocked_or_at_risk_corridors: z.array(
    z.object({
      corridor_name: z.string().min(1),
      risk_reason: z.string().min(1),
      intersects_hazard: z.boolean(),
    })
  ),
  isolated_hotspots: z.array(
    z.object({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      nearest_facility: z.string().min(1),
      isolation_reason: z.string().min(1),
    })
  ),
  spatial_summary: z.string().min(1),
});

export const spatialGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    accessible_facilities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          type: { type: Type.STRING },
          distance_km: { type: Type.NUMBER },
          eta_min: { type: Type.NUMBER },
          status: {
            type: Type.STRING,
            enum: ['Accessible', 'Caution', 'Impaired'],
          },
        },
        required: ['name', 'type', 'distance_km', 'eta_min', 'status'],
      },
    },
    blocked_or_at_risk_corridors: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          corridor_name: { type: Type.STRING },
          risk_reason: { type: Type.STRING },
          intersects_hazard: { type: Type.BOOLEAN },
        },
        required: ['corridor_name', 'risk_reason', 'intersects_hazard'],
      },
    },
    isolated_hotspots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          lat: { type: Type.NUMBER },
          lon: { type: Type.NUMBER },
          nearest_facility: { type: Type.STRING },
          isolation_reason: { type: Type.STRING },
        },
        required: ['lat', 'lon', 'nearest_facility', 'isolation_reason'],
      },
    },
    spatial_summary: { type: Type.STRING },
  },
  required: [
    'accessible_facilities',
    'blocked_or_at_risk_corridors',
    'isolated_hotspots',
    'spatial_summary',
  ],
};

export const triageOutputZodSchema = z.object({
  priority_zones: z.array(
    z.object({
      zone_id: z.string().min(1),
      label: z.string().min(1),
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      priority_level: z.enum(['Critical', 'High', 'Medium', 'Low']),
      composite_score: z.number().min(0).max(100),
      score_breakdown: z.object({
        life_safety: z.number().min(0).max(40),
        damage_severity: z.number().min(0).max(35),
        isolation_factor: z.number().min(0).max(25),
      }),
      explainable_rationale: z.string().min(1),
    })
  ),
});

export const triageGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    priority_zones: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          zone_id: { type: Type.STRING },
          label: { type: Type.STRING },
          lat: { type: Type.NUMBER },
          lon: { type: Type.NUMBER },
          priority_level: {
            type: Type.STRING,
            enum: ['Critical', 'High', 'Medium', 'Low'],
          },
          composite_score: { type: Type.NUMBER },
          score_breakdown: {
            type: Type.OBJECT,
            properties: {
              life_safety: { type: Type.NUMBER },
              damage_severity: { type: Type.NUMBER },
              isolation_factor: { type: Type.NUMBER },
            },
            required: ['life_safety', 'damage_severity', 'isolation_factor'],
          },
          explainable_rationale: { type: Type.STRING },
        },
        required: [
          'zone_id',
          'label',
          'lat',
          'lon',
          'priority_level',
          'composite_score',
          'score_breakdown',
          'explainable_rationale',
        ],
      },
    },
  },
  required: ['priority_zones'],
};

export const dispatchOutputZodSchema = z.object({
  mission_commander_brief: z.string().min(1),
  deployment_orders: z.array(
    z.object({
      order_id: z.string().min(1),
      unit_type: z.string().min(1),
      units_assigned: z.number().int().min(1),
      origin_facility: z.string().min(1),
      target_zone_id: z.string().min(1),
      target_coords: z.tuple([
        z.number().min(-90).max(90),
        z.number().min(-180).max(180),
      ]),
      route_eta_min: z.number().nonnegative(),
      action_steps: z.array(z.string().min(1)).min(1),
      explainability_why: z.string().min(1),
    })
  ),
  unmet_resource_gaps: z.array(z.string()),
  isro_satellite_tasking_recommendation: z.string().min(1),
});

export const dispatchGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    mission_commander_brief: { type: Type.STRING },
    deployment_orders: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          order_id: { type: Type.STRING },
          unit_type: { type: Type.STRING },
          units_assigned: { type: Type.INTEGER },
          origin_facility: { type: Type.STRING },
          target_zone_id: { type: Type.STRING },
          target_coords: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
          },
          route_eta_min: { type: Type.NUMBER },
          action_steps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          explainability_why: { type: Type.STRING },
        },
        required: [
          'order_id',
          'unit_type',
          'units_assigned',
          'origin_facility',
          'target_zone_id',
          'target_coords',
          'route_eta_min',
          'action_steps',
          'explainability_why',
        ],
      },
    },
    unmet_resource_gaps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    isro_satellite_tasking_recommendation: { type: Type.STRING },
  },
  required: [
    'mission_commander_brief',
    'deployment_orders',
    'unmet_resource_gaps',
    'isro_satellite_tasking_recommendation',
  ],
};
