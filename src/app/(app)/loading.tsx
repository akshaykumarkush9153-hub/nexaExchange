export default function AppLoading() {
  return (
    <div className="space-y-5">
      <div className="h-9 w-56 animate-pulse rounded-xl bg-[#e6ece7]" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, index) => (
          <div
            key={index}
            className="h-[104px] animate-pulse rounded-2xl border border-line bg-white"
            style={{ animationDelay: `${index * 40}ms` }}
          />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="h-72 animate-pulse rounded-2xl border border-line bg-white lg:col-span-2" />
        <div className="h-72 animate-pulse rounded-2xl border border-line bg-white" />
      </div>
    </div>
  );
}
