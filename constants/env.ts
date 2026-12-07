export default {
  /** Resolved on each access, so that it reflects the environment at use. */
  get PERSISTENT_DATA_BASEDIR(): string {
    return process.env.PERSISTENT_DATA_BASEDIR || "/var/lib/tingtt_gallery/";
  },
};
