export default function AppLoading() {
  return (
    <div className="space-y-5">
      <div className="skeleton h-28 rounded-3xl sm:h-32" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, index) => (
          <div
            key={index}
            className="skeleton h-[104px] rounded-2xl border border-line"
            style={{ animationDelay: `${index * 60}ms` }}
          />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="skeleton h-72 rounded-2xl border border-line lg:col-span-2" />
        <div className="skeleton h-72 rounded-2xl border border-line" />
      </div>
    </div>
  );
}
