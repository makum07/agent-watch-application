/** A data source as the sources API reports it: its config plus whether its folder exists. */
export interface SourceStatus {
  id: string;
  label: string;
  path: string;
  available: boolean;
  removable: boolean;
}
