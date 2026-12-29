/**
 * The regions of the Human Reference Atlas brain (HuBMAP HRA, "Allen brain",
 * version 1.4, CC BY 4.0), sorted into the areas a reader knows.
 *
 * The atlases the viewer pins hold the brain as one mesh. The region files, one
 * for each donor, name the same 141 regions on each side. The key is the node's
 * name in the file without its `Allen_` prefix and its `_L` or `_R` ending, so a
 * typing slip of the file (`ingulo_parahippocampal_isthmus`) stays in the key.
 *
 * The names and the sorting are TwinLLM's, not the atlas's: the file gives no
 * lobes, and a plain label for only some regions. Where a name alone says too
 * little ("lateral nucleus", "midline nuclear complex"), the region was placed by
 * where it lies in the file. Nobody trained in brain anatomy has checked it yet.
 *
 * Two faults of the file itself, measured on both donors' files:
 * - Its sides are the wrong way round for the body it stands in: the `_L` regions
 *   lie at smaller x than the `_R` ones, while in the same frame the atlas's left
 *   kidney and spleen lie at x > 0. `brainRegionOf` gives the body's own side.
 * - Seven regions do not lie where their names say, and an eighth is only a short
 *   piece of what its name means (`UNSURE_REGIONS`). They get no name here.
 */

/** The areas, outside first, in the order a page lists them. */
export const BRAIN_AREAS = {
  "frontal-lobe": "Frontal lobe",
  "parietal-lobe": "Parietal lobe",
  "temporal-lobe": "Temporal lobe",
  "occipital-lobe": "Occipital lobe",
  cerebellum: "Cerebellum",
  brainstem: "Brainstem",
  insula: "Insula",
  "cingulate-gyrus": "Cingulate gyrus",
  hippocampus: "Hippocampus and parahippocampal gyrus",
  amygdala: "Amygdala",
  "basal-ganglia": "Basal ganglia",
  thalamus: "Thalamus",
  hypothalamus: "Hypothalamus",
  "olfactory-areas": "Olfactory areas",
  "other-deep-parts": "Other deep parts",
  "white-matter": "White matter",
  ventricles: "Ventricles",
} as const;

export type BrainAreaId = keyof typeof BRAIN_AREAS;

export type BrainRegion = Readonly<{
  area: BrainAreaId;
  /** A reader's name, without the side. */
  name: string;
  /** The file draws this region whole and its parts again beside it. */
  whole?: true;
}>;

const REGIONS_BY_AREA: Readonly<Record<BrainAreaId, Readonly<Record<string, string>>>> = {
  "frontal-lobe": {
    superior_frontal_gyrus: "Superior frontal gyrus",
    middle_frontal_gyrus: "Middle frontal gyrus",
    inferior_frontal_gyrus_triangular_part: "Inferior frontal gyrus, triangular part",
    inferior_frontal_gyrus_opercular_part: "Inferior frontal gyrus, opercular part",
    frontal_operculum: "Frontal operculum",
    primary_motor_cortex: "Primary motor cortex",
    paracentral_lobule_rostral_part: "Paracentral lobule, front part",
    gyrus_rectus_straight_gyrus: "Gyrus rectus",
    medial_orbital_gyrus: "Medial orbital gyrus",
    anterior_intermediate_orbital_gyrus: "Anterior intermediate orbital gyrus",
    posterior_intermediate_orbital_gyrus: "Posterior intermediate orbital gyrus",
    lateral_orbital_gyrus: "Lateral orbital gyrus",
  },
  "parietal-lobe": {
    postcentral_gyrus: "Postcentral gyrus",
    paracentral_lobule_caudal_part: "Paracentral lobule, back part",
    supraparietal_lobule: "Superior parietal lobule",
    supramarginal_gyrus: "Supramarginal gyrus",
    angular_gyrus: "Angular gyrus",
    precuneus: "Precuneus",
    parietal_operculum: "Parietal operculum",
  },
  "temporal-lobe": {
    superior_temporal_gyrus: "Superior temporal gyrus",
    middle_temporal_gyrus: "Middle temporal gyrus",
    inferior_temporal_gyrus: "Inferior temporal gyrus",
    transverse_temporal_gyrus_Heschls_gyrus: "Heschl's gyrus",
    planum_temporale: "Planum temporale",
    planum_polare: "Planum polare",
    temporal_pole: "Temporal pole",
    occipitotemporal_fusiform_gyrus_temporal_part: "Fusiform gyrus, temporal part",
  },
  "occipital-lobe": {
    superior_occipital_gyrus: "Superior occipital gyrus",
    inferior_occipital_gyrus: "Inferior occipital gyrus",
    cuneus: "Cuneus",
    lingual_gyrus_medial_occipitotemporal_gyrus: "Lingual gyrus",
    lateral_occipitotemporal_fusiform_gyrus_occipital_part:
      "Fusiform gyrus, occipital part",
    occipital_pole: "Occipital pole",
  },
  cerebellum: {
    cerebellar_vermis: "Vermis",
    paravermis_of_cerebellum: "Paravermis",
    lateral_hemisphere_of_cerebellum: "Cerebellar hemisphere",
    cerebellar_deep_nuclei: "Deep cerebellar nuclei",
  },
  brainstem: {
    midbrain_tegmentum: "Midbrain tegmentum",
    cerebral_peduncle_crus_cerebri: "Cerebral peduncle",
    superior_colliculus: "Superior colliculus",
    inferior_colliculus: "Inferior colliculus",
    pretectal_region: "Pretectal region",
    substantia_nigra: "Substantia nigra",
    red_nucleus: "Red nucleus",
    basilar_part_of_pons: "Pons, front part",
    pontine_tegmentum: "Pons, back part",
    pyramidal_part_of_medulla_oblongata: "Medulla, pyramid",
    tegmentum_of_medulla_oblongata: "Medulla, back part",
    inferior_olive: "Inferior olive",
  },
  insula: {
    long_insular_gyri: "Long insular gyri",
    short_insular_gyri: "Short insular gyri",
    limen_insula: "Limen insula",
    frontal_agranular_insular_cortex_area_Fl: "Agranular insular cortex, frontal",
    temporal_agranular_insular_cortex_area_Tl: "Agranular insular cortex, temporal",
  },
  "cingulate-gyrus": {
    cingulate_gyrus_rostral_anterior_part: "Cingulate gyrus, front part",
    cingulate_gyrus_caudal_posterior_part: "Cingulate gyrus, back part",
    ingulo_parahippocampal_isthmus: "Isthmus of the cingulate gyrus",
    subcallosal_gyrus_parolfactory_gyrus: "Subcallosal gyrus",
  },
  hippocampus: {
    head_of_hippocampus: "Head of hippocampus",
    body_of_hippocampus: "Body of hippocampus",
    tail_of_hippocampus: "Tail of hippocampus",
    anterior_parahippocampal_gyrus: "Anterior parahippocampal gyrus",
    posterior_parahippocampal_gyrus: "Posterior parahippocampal gyrus",
    gyrus_ambiens: "Gyrus ambiens",
  },
  amygdala: {
    amygdaloid_complex: "Amygdala",
    anterior_amygdaloid_area: "Anterior amygdaloid area",
    central_nuclear_group: "Central nuclei of the amygdala",
    lateral_nucleus: "Lateral nucleus of the amygdala",
    basolateral_nucleus_basal_nucleus: "Basolateral nucleus of the amygdala",
    basomedial_nucleus_accessory_basal_nucleus: "Basomedial nucleus of the amygdala",
    anterior_cortical_nucleus: "Anterior cortical nucleus of the amygdala",
    posterior_cortical_nucleus: "Posterior cortical nucleus of the amygdala",
    medial_nucleus: "Medial nucleus of the amygdala",
    amygdalohippocampal_area: "Amygdalohippocampal area",
  },
  "basal-ganglia": {
    head_of_caudate: "Head of caudate",
    body_of_caudate: "Body of caudate",
    tail_of_caudate: "Tail of caudate",
    putamen: "Putamen",
    nucleus_accumbens: "Nucleus accumbens",
    external_segment_of_globus_pallidus: "External segment of globus pallidus",
    internal_segment_of_globus_pallidus: "Internal segment of globus pallidus",
    subthalamic_nucleus: "Subthalamic nucleus",
  },
  thalamus: {
    thalamus: "Thalamus",
    anterior_nuclear_complex_of_thalamus: "Anterior nuclear complex of thalamus",
    midline_nuclear_complex: "Midline nuclei of thalamus",
    lateral_dorsal_nucleus_of_thalamus: "Lateral dorsal nucleus of thalamus",
    mediodorsal_nucleus_of_thalamus: "Mediodorsal nucleus of thalamus",
    reuniens_nucleus_medioventral_nucleus_of_thalamus: "Reuniens nucleus of thalamus",
    lateral_posterior_nucleus_of_thalamus: "Lateral posterior nucleus of thalamus",
    pulvinar_of_thalamus: "Pulvinar of thalamus",
    ventral_anterior_nucleus_of_thalamus: "Ventral anterior nucleus of thalamus",
    ventral_lateral_nucleus_of_thalamus: "Ventral lateral nucleus of thalamus",
    ventral_posterior_lateral_nucleus: "Ventral posterior lateral nucleus of thalamus",
    ventral_posterior_medial_nucleus: "Ventral posterior medial nucleus of thalamus",
    dorsal_lateral_geniculate_nucleus: "Lateral geniculate nucleus",
    medial_geniculate_nuclei: "Medial geniculate nuclei",
    centromedian_nucleus_of_thalamus: "Centromedian nucleus of thalamus",
    parafascicular_nucleus_of_thalamus: "Parafascicular nucleus of thalamus",
  },
  hypothalamus: {
    hypothalamus: "Hypothalamus",
    preoptic_region_of_HTH: "Preoptic region of hypothalamus",
    supraoptic_region_of_HTH: "Supraoptic region of hypothalamus",
    tuberal_region_of_HTH: "Tuberal region of hypothalamus",
    mammillary_region_of_HTH: "Mammillary region of hypothalamus",
  },
  "olfactory-areas": {
    olfactory_bulb: "Olfactory bulb",
    olfactory_tract: "Olfactory tract",
    anterior_olfactory_nucleus: "Anterior olfactory nucleus",
    lateral_olfactory_gyrus: "Lateral olfactory gyrus",
    piriform_region: "Piriform cortex",
  },
  "other-deep-parts": {
    basal_forebrain: "Basal forebrain",
    septal_nuclei: "Septal nuclei",
    bed_nucleus_of_stria_terminalis: "Bed nucleus of stria terminalis",
    claustrum: "Claustrum",
    zona_incerta: "Zona incerta",
    habenular_nuclei: "Habenular nuclei",
    pineal_body: "Pineal body",
  },
  "white-matter": {
    white_matter_of_forebrain: "White matter of forebrain",
    white_matter_of_hindbrain: "White matter of hindbrain",
    corpus_callosum: "Corpus callosum",
    anterior_commissure: "Anterior commissure",
    fornix: "Fornix",
    mammillothalamic_tract: "Mammillothalamic tract",
    optic_tract: "Optic tract",
    superior_cerebellar_peduncle_brachium_conjunctivum: "Superior cerebellar peduncle",
    middle_cerebellar_peduncle: "Middle cerebellar peduncle",
    inferior_cerebellar_peduncle: "Inferior cerebellar peduncle",
  },
  ventricles: {
    anterior_horn_of_lateral_ventricle: "Anterior horn of lateral ventricle",
    body_of_lateral_ventricle: "Body of lateral ventricle",
    posterior_horn_of_lateral_ventricle: "Posterior horn of lateral ventricle",
    inferior_horn_of_lateral_ventricle: "Inferior horn of lateral ventricle",
    third_ventricle: "Third ventricle",
    cerebral_aqueduct: "Cerebral aqueduct",
    fourth_ventricle: "Fourth ventricle",
    central_canal_of_medulla_oblongata: "Central canal of the medulla",
  },
};

/** Drawn whole and again as their own nuclei: a page shows one or the other. */
const DRAWN_WHOLE: ReadonlySet<string> = new Set([
  "amygdaloid_complex",
  "hypothalamus",
  "thalamus",
]);

/** Every region whose name fits its place, by its key. */
export const BRAIN_REGIONS: ReadonlyMap<string, BrainRegion> = new Map(
  (Object.keys(REGIONS_BY_AREA) as BrainAreaId[]).flatMap((area) =>
    Object.entries(REGIONS_BY_AREA[area]).map(([key, name]): [string, BrainRegion] => [
      key,
      { area, name, ...(DRAWN_WHOLE.has(key) ? { whole: true as const } : {}) },
    ]),
  ),
);

/**
 * Regions whose name in the file does not fit their place, with the area they lie
 * in, or null where that is not clear either. `frontal_pole` lies in the back half
 * of the brain, `frontomarginal_gyrus` under the temporal lobe, and the perirhinal
 * gyrus beside the tail of the hippocampus; `rostral_gyrus` and
 * `paracingulate_gyrus` lie at the very front, where the frontal pole belongs; `posteroventral_putamen` lies between
 * the cingulate and the superior frontal gyrus. `atrium_of_lateral_ventricle` is no
 * ventricle: it lies on the inner side of the frontal lobe, beside the gyrus rectus.
 * `optic_radiation` is a piece 13 mm long in front of the geniculate nucleus, though
 * it should run from there to the back of the brain. To draw, never to name.
 */
export const UNSURE_REGIONS: ReadonlyMap<string, BrainAreaId | null> = new Map([
  ["frontal_pole", null],
  ["frontomarginal_gyrus", "temporal-lobe"],
  ["perirhinal_gyrus_rostral_part_of_FuGt", null],
  ["rostral_gyrus", "frontal-lobe"],
  ["paracingulate_gyrus", "frontal-lobe"],
  ["posteroventral_putamen", null],
  ["atrium_of_lateral_ventricle", "frontal-lobe"],
  ["optic_radiation", "white-matter"],
]);

const REGION_NODE = /^Allen_(.+)_([LR])$/;

export type BrainNode = Readonly<{
  key: string;
  /** The side of the body it lies on, not the letter the file gives it. */
  side: "left" | "right";
  /** Null where neither name nor place settles it. */
  area: BrainAreaId | null;
  /** Null for a region of `UNSURE_REGIONS`. */
  name: string | null;
  whole?: true;
}>;

/**
 * The region a node of the file is, on the side of the body it lies on. The side
 * comes from the name's last letter, turned round (see above), and not from the
 * parent: some regions hang under the other hemisphere's group. Null for a node
 * that is not a region, such as a group or the optic chiasm, which the pinned
 * atlases already name.
 */
export const brainRegionOf = (nodeName: string): BrainNode | null => {
  const [, key, letter] = REGION_NODE.exec(nodeName) ?? [];
  if (key === undefined) return null;
  const side = letter === "L" ? "right" : "left";
  const region = BRAIN_REGIONS.get(key);
  if (region) return { ...region, key, side };
  const area = UNSURE_REGIONS.get(key);
  return area === undefined ? null : { key, side, area, name: null };
};
