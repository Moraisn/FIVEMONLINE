export interface Activity {
    name: string;
    label: string;
    diminutif: string;
}

export type ActivityCreationData = {
    type: 'crew' | 'company' | 'faction'
}